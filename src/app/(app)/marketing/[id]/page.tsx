import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { formatAddress } from "@/lib/address";
import { formatDateTime } from "@/lib/time";
import { CHANNEL_LABELS, describeAudience, parseAudience, personalise, renderEmailHtml, waLink } from "@/lib/marketing";
import { getCampaign, handledRecipients, pendingRecipients } from "@/server/queries/marketing";
import { countAudience } from "@/server/marketing/audience";
import { emailMode, waApiReady } from "@/server/marketing/senders";
import { getCompanySettings } from "@/server/settings";
import { Alert, ButtonLink, Card, DescriptionList, PageHeader, Skeleton } from "@/components/ui";
import { CampaignStatusBadge, RecipientStatusBadge } from "@/components/badges";
import { WhatsAppBubble } from "@/components/forms/campaign-form";
import { AutoWhatsappButton, DeleteDraftButton, QueueRow, RequeueButton, ResumeButtons, StartButton, TestEmailButton } from "./controls";

export const metadata: Metadata = { title: "Campaign" };
// Email batches are sent inside the Send / Resume actions on this page.
export const maxDuration = 60;

export default function CampaignPage({ params }: PageProps<"/marketing/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[480px] rounded-2xl" />}>
      <Campaign params={params} />
    </Suspense>
  );
}

const sample = { name: "Priya Sharma" };

async function Campaign({ params }: { params: PageProps<"/marketing/[id]">["params"] }) {
  const user = await requireUser("campaign:view");
  const { id } = await params;
  const c = await getCampaign(id);
  if (!c) notFound();
  const manage = can(user.role, "campaign:manage");
  const audience = parseAudience(c.audience);
  const isEmail = c.channel === "EMAIL";
  const mode = emailMode();

  const company = await getCompanySettings();
  const preview = isEmail
    ? renderEmailHtml({
        subject: personalise(c.subject ?? "", sample),
        body: personalise(c.body, sample),
        ctaLabel: c.ctaLabel,
        ctaUrl: c.ctaUrl,
        logoUrl: "/sle-mark.png",
        company: { name: company.name, address: formatAddress(company) || null, website: company.website },
        unsubscribeUrl: "#",
      })
    : null;

  return (
    <>
      <PageHeader
        title={c.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <CampaignStatusBadge status={c.status} />
            <span>{CHANNEL_LABELS[c.channel]} · <span className="font-mono text-xs">{c.code}</span></span>
          </span>
        }
        actions={
          manage && c.status === "DRAFT" ? (
            <>
              <DeleteDraftButton id={c.id} />
              <ButtonLink href={`/marketing/${c.id}/edit`} variant="secondary">Edit</ButtonLink>
            </>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-5">
        <div className="stagger space-y-6 lg:col-span-3">
          {c.status === "DRAFT" ? (
            <DraftCard id={c.id} audienceText={describeAudience(audience)} count={(await countAudience(audience, c.channel)).reachable} isEmail={isEmail} manage={manage} mode={mode} />
          ) : isEmail ? (
            <EmailProgress id={c.id} counts={c.counts} manage={manage} />
          ) : (
            <WhatsappQueue id={c.id} body={c.body} counts={c.counts} canSend={can(user.role, "campaign:whatsapp")} auto={manage && waApiReady() && !!c.waTemplate} />
          )}
          {c.status !== "DRAFT" && <Recipients id={c.id} isEmail={isEmail} canRequeue={!isEmail && can(user.role, "campaign:whatsapp")} />}
        </div>

        <div className="stagger space-y-6 lg:col-span-2">
          <Card title="Message">
            {preview ? (
              <div className="-m-5 overflow-hidden rounded-b-2xl">
                <div className="border-b border-stone-900/[0.06] px-5 py-3 text-sm">
                  <span className="text-stone-500">Subject </span>
                  <span className="text-stone-900">{personalise(c.subject ?? "", sample)}</span>
                </div>
                <iframe title="Email preview" srcDoc={preview} sandbox="" className="block h-[520px] w-full bg-[#f7f4ee]" />
              </div>
            ) : (
              <WhatsAppBubble text={personalise(c.body, sample)} />
            )}
          </Card>
          <Card title="Details">
            <DescriptionList
              items={[
                { label: "Audience", value: describeAudience(audience) },
                { label: "Created by", value: `${c.createdBy?.name ?? "—"}, ${formatDateTime(c.createdAt)}` },
                { label: "Started", value: c.startedAt ? formatDateTime(c.startedAt) : "Not yet" },
                { label: "Finished", value: c.completedAt ? formatDateTime(c.completedAt) : c.status === "DRAFT" ? "—" : "Not yet" },
                ...(c.waTemplate ? [{ label: "WhatsApp template", value: <span className="font-mono text-xs">{c.waTemplate} ({c.waLanguage ?? "en"})</span> }] : []),
              ]}
            />
          </Card>
        </div>
      </div>
    </>
  );
}

function DraftCard({ id, audienceText, count, isEmail, manage, mode }: { id: string; audienceText: string; count: number; isEmail: boolean; manage: boolean; mode: ReturnType<typeof emailMode> }) {
  const noun = count === 1 ? "person" : "people";
  return (
    <Card title="Ready to send">
      <div className="flex items-baseline gap-3">
        <span className="font-display text-[44px] leading-[48px] tabular-nums lining-nums text-stone-900">{count.toLocaleString("en-IN")}</span>
        <span className="text-sm text-stone-600">{noun} will get this {isEmail ? "email" : "WhatsApp message"}</span>
      </div>
      <p className="mt-1 text-sm text-stone-500">{audienceText}</p>
      <p className="mt-4 text-sm leading-6 text-stone-600">
        {isEmail
          ? "Everyone in the audience with an email address who hasn't unsubscribed. Each email has an unsubscribe link."
          : "Only people marked as opted in to WhatsApp. You'll send each message from WhatsApp, one tap per person, and the CRM keeps track."}
      </p>
      {isEmail && mode === "off" && (
        <div className="mt-4">
          <Alert tone="info">Email sending isn&apos;t set up yet. Once the Resend key is added, the Send button switches on.</Alert>
        </div>
      )}
      {isEmail && mode === "dry-run" && (
        <div className="mt-4">
          <Alert tone="info">Local dry run: emails are saved to the .outbox folder instead of being sent.</Alert>
        </div>
      )}
      {manage && (
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <StartButton id={id} label={isEmail ? `Send to ${count.toLocaleString("en-IN")} ${noun}` : `Start WhatsApp queue`} disabled={count === 0 || (isEmail && mode === "off")} confirmText={isEmail ? `Send this email to ${count} ${noun} now? This can't be undone.` : null} />
          {isEmail && mode !== "off" && <TestEmailButton id={id} />}
        </div>
      )}
    </Card>
  );
}

type Counts = { PENDING: number; SENT: number; FAILED: number; SKIPPED: number; total: number };

function Progress({ counts }: { counts: Counts }) {
  const done = counts.total - counts.PENDING;
  const pct = counts.total ? done / counts.total : 0;
  const items = [
    { label: "Sent", value: counts.SENT },
    { label: "To send", value: counts.PENDING },
    { label: "Failed", value: counts.FAILED },
    { label: "Skipped", value: counts.SKIPPED },
  ];
  return (
    <>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {items.map((i) => (
          <div key={i.label}>
            <dt className="text-xs text-stone-500">{i.label}</dt>
            <dd className={`mt-0.5 text-[22px] leading-8 tabular-nums ${i.label === "Failed" && i.value ? "text-red-700" : "text-stone-900"}`}>{i.value.toLocaleString("en-IN")}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-stone-100">
        <div className="h-full w-full origin-left animate-grow-x rounded-full bg-emerald-700 transition-transform duration-700" style={{ transform: `scaleX(${pct})` }} />
      </div>
      <p className="mt-2 text-xs text-stone-500">{Math.round(pct * 100)}% done</p>
    </>
  );
}

function EmailProgress({ id, counts, manage }: { id: string; counts: Counts; manage: boolean }) {
  return (
    <Card title="Delivery">
      <Progress counts={counts} />
      {manage && (counts.PENDING > 0 || counts.FAILED > 0) && (
        <div className="mt-5">
          <ResumeButtons id={id} pending={counts.PENDING} failed={counts.FAILED} />
        </div>
      )}
    </Card>
  );
}

async function WhatsappQueue({ id, body, counts, canSend, auto }: { id: string; body: string; counts: Counts; canSend: boolean; auto: boolean }) {
  const queue = await pendingRecipients(id);
  return (
    <Card title={`To message (${counts.PENDING.toLocaleString("en-IN")})`}>
      <Progress counts={counts} />
      {auto && counts.PENDING > 0 && (
        <div className="mt-5">
          <AutoWhatsappButton id={id} pending={counts.PENDING} />
        </div>
      )}
      {queue.length === 0 ? (
        <p className="mt-5 text-sm text-stone-600">Everyone in this campaign has been messaged or skipped.</p>
      ) : (
        <>
          <p className="mt-5 text-sm leading-6 text-stone-600">
            Open WhatsApp sends you to the chat with the message ready. Press Send there, then come back for the next person.
          </p>
          <ul className="mt-3 divide-y divide-stone-100">
            {queue.map((r) => (
              <QueueRow
                key={r.id}
                id={r.id}
                name={r.customer.name}
                meta={[r.customer.businessName, r.customer.city, `+${r.address}`].filter(Boolean).join(" · ")}
                href={waLink(r.address, personalise(body, r.customer))}
                customerHref={`/customers/${r.customer.id}`}
                canSend={canSend}
              />
            ))}
          </ul>
          {counts.PENDING > queue.length && <p className="mt-3 text-xs text-stone-500">Showing the next {queue.length} of {counts.PENDING.toLocaleString("en-IN")}</p>}
        </>
      )}
    </Card>
  );
}

async function Recipients({ id, isEmail, canRequeue }: { id: string; isEmail: boolean; canRequeue: boolean }) {
  const rows = await handledRecipients(id);
  if (rows.length === 0) return null;
  return (
    <Card title={isEmail ? "Recipients" : "Done"}>
      <div className="-m-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs text-stone-500">
            <tr>
              <th className="px-5 py-2.5 font-medium">Name</th>
              <th className="px-3 py-2.5 font-medium">{isEmail ? "Email" : "Number"}</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-5 py-2.5 font-medium">When</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="px-5 py-3">
                  <Link href={`/customers/${r.customer.id}`} className="text-stone-900 hover:text-emerald-800">{r.customer.name}</Link>
                  {r.error && <p className="mt-0.5 max-w-72 text-xs text-red-700">{r.error}</p>}
                </td>
                <td className="px-3 py-3 text-stone-600">{isEmail ? r.address : `+${r.address}`}</td>
                <td className="px-3 py-3">
                  <div className="flex items-center gap-2">
                    <RecipientStatusBadge status={r.status} />
                    {canRequeue && r.status === "SKIPPED" && !r.error && <RequeueButton id={r.id} />}
                  </div>
                </td>
                <td className="px-5 py-3 whitespace-nowrap text-stone-600">
                  {r.sentAt ? formatDateTime(r.sentAt) : "—"}
                  {r.sentBy && !isEmail && <p className="text-xs text-stone-500">{r.sentBy.name}</p>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
