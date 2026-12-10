import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { headers } from "next/headers";
import type { LeadEventStatus, LeadProvider } from "@/generated/prisma/enums";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/time";
import { Badge, Card, PageHeader, Skeleton, TableSkeleton, cx } from "@/components/ui";
import { meta, metaApiReady, metaWebhookReady, pageSubscriptionStatus, whatsappSignupReady } from "@/server/leads/meta";
import {
  metaImportAction,
  metaSubscribeAction,
  processPendingAction,
  retryLeadAction,
  type WhatsAppConnection,
} from "@/server/actions/leads";
import { ActionButton, ImportForm } from "./lead-actions";
import { WhatsAppConnect } from "./whatsapp-connect";

export const metadata: Metadata = { title: "Lead capture" };

const STATUS: Record<LeadEventStatus, { label: string; style: string }> = {
  PENDING: { label: "Waiting", style: "bg-stone-50 text-stone-700 ring-stone-300" },
  PROCESSING: { label: "Processing", style: "bg-sky-50 text-sky-800 ring-sky-200" },
  CREATED: { label: "New enquiry", style: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  MERGED: { label: "Added to open enquiry", style: "bg-teal-50 text-teal-800 ring-teal-200" },
  IGNORED: { label: "Ignored", style: "bg-amber-50 text-amber-800 ring-amber-200" },
  LOGGED: { label: "Chat logged", style: "bg-stone-50 text-stone-700 ring-stone-300" },
  FAILED: { label: "Failed", style: "bg-red-50 text-red-800 ring-red-200" },
};

const PROVIDER: Record<LeadProvider, string> = {
  META: "Meta lead ad",
  WEBSITE: "Website form",
  SHOPIFY: "Shopify",
  WHATSAPP: "WhatsApp",
};

export default function LeadCapturePage() {
  return (
    <>
      <PageHeader
        title="Lead capture"
        subtitle="Leads from Facebook/Instagram lead ads, WhatsApp and website forms become enquiries automatically. Repeat leads from the same phone or email are added to that customer's open enquiry instead of creating duplicates."
      />
      <Suspense fallback={<TableSkeleton rows={6} />}>
        <Content />
      </Suspense>
    </>
  );
}

async function Content() {
  await requireUser("lead:manage");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "your-domain";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const base = `${proto}://${host}`;

  const [events, counts, waSetting, lastWa] = await loadLeads();
  const wa = waSetting?.value as WhatsAppConnection | undefined;
  const count = (s: LeadEventStatus) => counts.find((c) => c.status === s)?._count ?? 0;
  const waiting = count("PENDING") + count("FAILED") + count("PROCESSING");
  const assignee = process.env.LEAD_ASSIGNEE_EMAIL?.trim();

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="New enquiries (30 days)" value={count("CREATED")} />
        <Stat label="Added to open enquiries" value={count("MERGED")} hint={count("LOGGED") ? `+ ${count("LOGGED")} WhatsApp messages logged` : undefined} />
        <Stat label="Ignored" value={count("IGNORED")} hint="No phone or email" />
        <Stat label="Waiting / failed" value={waiting} tone={waiting ? "warn" : undefined} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Facebook & Instagram lead ads">
          <div className="space-y-4 text-sm">
            <Checklist
              items={[
                ["META_APP_SECRET", Boolean(meta.appSecret)],
                ["META_VERIFY_TOKEN", Boolean(meta.verifyToken)],
                ["META_ACCESS_TOKEN", Boolean(meta.accessToken)],
                ["META_PAGE_ID", Boolean(meta.pageId)],
              ]}
            />
            <Setting label="Webhook callback URL" value={`${base}/api/hooks/meta`} />
            <p className="text-stone-600">
              In the Meta app: <b>Webhooks → Page</b>, paste this URL and the value of <code>META_VERIFY_TOKEN</code>, then
              subscribe to <b>leadgen</b>.
            </p>
            {metaApiReady() && meta.pageId ? (
              <>
                <Suspense fallback={<Skeleton className="h-6 w-64" />}>
                  <MetaPageStatus />
                </Suspense>
                <ActionButton action={metaSubscribeAction} label="Connect Page to the CRM" pendingLabel="Connecting…" />
                <div className="border-t border-stone-100 pt-4">
                  <p className="mb-2 text-stone-600">Catch up on leads that arrived before setup or while the webhook was down. Leads already in the CRM are skipped.</p>
                  <ImportForm action={metaImportAction} />
                </div>
              </>
            ) : (
              <p className="text-amber-800">
                {metaWebhookReady() ? "Webhook is ready. " : ""}Add the missing settings in Vercel → Settings → Environment Variables, then redeploy.
              </p>
            )}
          </div>
        </Card>

        <Card title="Website / WordPress forms">
          <div className="space-y-4 text-sm">
            <Checklist items={[["LEAD_FORM_SECRET", Boolean(process.env.LEAD_FORM_SECRET)]]} />
            <Setting label="Webhook URL (POST)" value={`${base}/api/hooks/website`} />
            <p className="text-stone-600">
              Send the header <code>Authorization: Bearer &lt;LEAD_FORM_SECRET&gt;</code>. If the form plugin can&apos;t set
              headers, add <code>?key=&lt;LEAD_FORM_SECRET&gt;</code> to the URL instead. Fields named like name, phone,
              email, product and message are recognised automatically (including Contact Form 7&apos;s{" "}
              <code>your-name</code> style); any other answers are kept in the enquiry description.
            </p>
            <p className="text-stone-600">
              Call it from the website&apos;s server (WPForms / Contact Form 7 webhook add-on, Elementor, Zapier, Make), not
              from browser JavaScript, so the secret stays private.
            </p>
          </div>
        </Card>

        <Card title="WhatsApp" className="lg:col-span-2">
          <div className="grid grid-cols-1 gap-6 text-sm lg:grid-cols-2">
            <div className="space-y-4">
              {wa ? (
                <p className="text-emerald-800">
                  Connected: <b>{wa.displayPhone ?? wa.phoneNumberId}</b>
                  {wa.verifiedName ? <> ({wa.verifiedName})</> : null} since {formatDateTime(new Date(wa.connectedAt))}.
                  {lastWa ? <> Last message {formatDateTime(lastWa.receivedAt)}.</> : <> No messages received yet.</>}
                </p>
              ) : (
                <p className="text-stone-600">Not connected yet.</p>
              )}
              <p className="text-stone-600">
                Staff keep chatting in the <b>WhatsApp Business app</b> as today. The CRM gets a copy of every message: a
                message from an unknown number creates a customer and a New enquiry; messages from existing customers,
                and SLE&apos;s replies from the app, are logged on the customer&apos;s timeline.
              </p>
              <Checklist items={[["META_APP_ID", Boolean(meta.appId)], ["META_WA_CONFIG_ID", Boolean(meta.waConfigId)]]} />
              {whatsappSignupReady() ? (
                <WhatsAppConnect appId={meta.appId} configId={meta.waConfigId} version={meta.version} />
              ) : (
                <p className="text-amber-800">Add META_APP_ID and META_WA_CONFIG_ID in Vercel, then redeploy, to enable the Connect button.</p>
              )}
            </div>
            <div className="space-y-4">
              <Setting label="Webhook callback URL (same as lead ads)" value={`${base}/api/hooks/meta`} />
              <p className="text-stone-600">
                In the Meta app: <b>WhatsApp → Configuration → Webhook</b>, use this URL and <code>META_VERIFY_TOKEN</code>,
                then subscribe to <b>messages</b> and <b>smb_message_echoes</b>.
              </p>
            </div>
          </div>
        </Card>
      </div>

      <Card
        title="Recent leads"
        actions={waiting ? <ActionButton action={processPendingAction} label={`Retry ${waiting} waiting`} pendingLabel="Processing…" compact /> : undefined}
      >
        <p className="mb-4 text-sm text-stone-600">
          New enquiries are {assignee ? <>assigned to <b>{assignee}</b></> : <>left <b>unassigned</b>; find them under Enquiries → Unassigned</>}.
          {" "}Change this with <code>LEAD_ASSIGNEE_EMAIL</code>.
        </p>
        {events.length === 0 ? (
          <p className="py-6 text-center text-sm text-stone-500">No leads have come in yet.</p>
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-stone-100 text-left text-xs uppercase tracking-wide text-stone-500">
                  <th className="px-5 py-2 font-medium">Received</th>
                  <th className="px-3 py-2 font-medium">From</th>
                  <th className="px-3 py-2 font-medium">Customer</th>
                  <th className="px-3 py-2 font-medium">Result</th>
                  <th className="px-5 py-2 font-medium">Enquiry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {events.map((e) => (
                  <tr key={e.id} className="align-top">
                    <td className="px-5 py-2.5 whitespace-nowrap text-stone-600">{formatDateTime(e.receivedAt)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{PROVIDER[e.provider]}</td>
                    <td className="px-3 py-2.5">
                      {e.customer ? (
                        <Link href={`/customers/${e.customer.id}`} className="font-medium text-emerald-800 hover:underline">
                          {e.customer.name}
                        </Link>
                      ) : (
                        <span className="text-stone-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge className={STATUS[e.status].style}>{STATUS[e.status].label}</Badge>
                      {e.error && <p className={cx("mt-1 max-w-md text-xs", e.status === "FAILED" ? "text-red-700" : "text-stone-500")}>{e.error}</p>}
                      {e.status === "FAILED" && (
                        <div className="mt-1">
                          <ActionButton action={retryLeadAction.bind(null, e.id)} label="Retry" pendingLabel="Retrying…" variant="ghost" compact />
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-2.5 whitespace-nowrap">
                      {e.enquiry ? (
                        <Link href={`/enquiries/${e.enquiry.id}`} className="font-medium text-emerald-800 hover:underline">
                          {e.enquiry.code}
                        </Link>
                      ) : (
                        <span className="text-stone-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function loadLeads() {
  return Promise.all([
    db.leadEvent.findMany({
      // Routine chat messages are on the customer timeline; keep this table to leads and problems.
      where: { status: { not: "LOGGED" } },
      orderBy: { receivedAt: "desc" },
      take: 50,
      include: {
        customer: { select: { id: true, name: true, code: true } },
        enquiry: { select: { id: true, code: true } },
      },
    }),
    db.leadEvent.groupBy({
      by: ["status"],
      where: { receivedAt: { gte: new Date(Date.now() - 30 * 86400_000) } },
      _count: true,
    }),
    db.appSetting.findUnique({ where: { key: "whatsapp" } }),
    db.leadEvent.findFirst({ where: { provider: "WHATSAPP" }, orderBy: { receivedAt: "desc" }, select: { receivedAt: true } }),
  ]);
}

async function MetaPageStatus() {
  const s = await pageSubscriptionStatus(meta.pageId).catch((e: unknown) => (e instanceof Error ? e.message : "unknown error"));
  if (typeof s === "string") return <p className="text-red-700">Couldn&apos;t reach Meta: {s}</p>;
  return (
    <p className={s.subscribed ? "text-emerald-800" : "text-amber-800"}>
      Page <b>{s.pageName}</b>: {s.subscribed ? "connected, new leads arrive automatically." : "not connected yet. Click the button below."}
    </p>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: number; hint?: string; tone?: "warn" }) {
  return (
    <div className={cx("rounded-xl border bg-white p-4 shadow-sm", tone === "warn" ? "border-amber-300" : "border-stone-200")}>
      <p className="text-xs text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-stone-900">{value}</p>
      {hint && <p className="text-xs text-stone-400">{hint}</p>}
    </div>
  );
}

function Checklist({ items }: { items: [string, boolean][] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map(([name, ok]) => (
        <li key={name}>
          <Badge className={ok ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-stone-50 text-stone-500 ring-stone-300"}>
            {ok ? "✓" : "✗"} {name}
          </Badge>
        </li>
      ))}
    </ul>
  );
}

function Setting({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-medium text-stone-500">{label}</p>
      <code className="mt-1 block break-all rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-800 ring-1 ring-stone-200">{value}</code>
    </div>
  );
}
