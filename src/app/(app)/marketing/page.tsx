import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { formatDate } from "@/lib/time";
import { CHANNEL_LABELS, describeAudience, parseAudience } from "@/lib/marketing";
import { listCampaigns } from "@/server/queries/marketing";
import { reachSummary } from "@/server/marketing/audience";
import { ButtonLink, EmptyState, PageHeader, Skeleton, TableSkeleton } from "@/components/ui";
import { CampaignStatusBadge } from "@/components/badges";

export const metadata: Metadata = { title: "Marketing" };

export default function MarketingPage() {
  return (
    <>
      <PageHeader
        title="Marketing"
        subtitle="Invites and updates to your leads and customers, by email and WhatsApp"
        actions={
          <Suspense>
            <NewButton />
          </Suspense>
        }
      />
      <Suspense fallback={<ReachSkeleton />}>
        <Reach />
      </Suspense>
      <Suspense fallback={<TableSkeleton />}>
        <Campaigns />
      </Suspense>
    </>
  );
}

async function NewButton() {
  const user = await requireUser("campaign:view");
  return can(user.role, "campaign:manage") ? <ButtonLink href="/marketing/new">New campaign</ButtonLink> : null;
}

async function Reach() {
  await requireUser("campaign:view");
  const r = await reachSummary();
  const stats = [
    { label: "Can be emailed", value: r.email, hint: r.unsubscribed ? `${r.unsubscribed} unsubscribed` : "Everyone with an email address" },
    { label: "Opted in to WhatsApp", value: r.whatsapp, hint: "Tick WhatsApp opt-in on a customer once they agree" },
    { label: "Contacts in the CRM", value: r.total, hint: "Leads and customers" },
  ];
  return (
    <div className="stagger mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
      {stats.map((s) => (
        <div key={s.label} className="animate-rise rounded-2xl border border-stone-900/[0.08] bg-white px-5 py-4">
          <p className="text-sm text-stone-600">{s.label}</p>
          <p className="mt-1 text-[28px] leading-9 tabular-nums text-stone-900">{s.value.toLocaleString("en-IN")}</p>
          <p className="text-xs text-stone-500">{s.hint}</p>
        </div>
      ))}
    </div>
  );
}

function ReachSkeleton() {
  return (
    <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
      {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-[108px] rounded-2xl" />)}
    </div>
  );
}

async function Campaigns() {
  const user = await requireUser("campaign:view");
  const rows = await listCampaigns();
  if (rows.length === 0) {
    return (
      <EmptyState title="No campaigns yet">
        {can(user.role, "campaign:manage")
          ? "Start with a sales invite or an update. You'll see a preview and who it reaches before anything is sent."
          : "Campaigns your team creates will appear here."}
      </EmptyState>
    );
  }
  return (
    <div className="animate-rise overflow-x-auto rounded-2xl border border-stone-900/[0.08] bg-white">
      <table className="w-full text-sm">
        <thead className="bg-stone-50 text-left text-xs text-stone-500">
          <tr>
            <th className="px-4 py-3 font-medium">Campaign</th>
            <th className="px-4 py-3 font-medium">Channel</th>
            <th className="px-4 py-3 font-medium">Audience</th>
            <th className="px-4 py-3 text-right font-medium">Sent</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">Created</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {rows.map((c) => (
            <tr key={c.id} className="relative transition-colors hover:bg-stone-50">
              <td className="px-4 py-3">
                <Link href={`/marketing/${c.id}`} className="font-medium text-stone-900 after:absolute after:inset-0 hover:text-emerald-800">{c.name}</Link>
                <p className="font-mono text-xs text-stone-500">{c.code}</p>
              </td>
              <td className="px-4 py-3 text-stone-700">{CHANNEL_LABELS[c.channel]}</td>
              <td className="max-w-72 truncate px-4 py-3 text-stone-600">{describeAudience(parseAudience(c.audience))}</td>
              <td className="px-4 py-3 text-right tabular-nums text-stone-900">
                {c.status === "DRAFT" ? <span className="text-stone-400">—</span> : <>{c.counts.SENT.toLocaleString("en-IN")}<span className="text-stone-400"> / {c.counts.total.toLocaleString("en-IN")}</span></>}
              </td>
              <td className="px-4 py-3"><CampaignStatusBadge status={c.status} /></td>
              <td className="px-4 py-3 whitespace-nowrap text-stone-600">{formatDate(c.createdAt)}<p className="text-xs text-stone-500">{c.createdBy?.name ?? ""}</p></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
