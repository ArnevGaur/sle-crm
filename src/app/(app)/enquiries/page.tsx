import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { PRIORITY_LABELS, SOURCE_LABELS, STAGE_LABELS, options } from "@/lib/labels";
import { formatDate, formatDbDate, todayDbDate } from "@/lib/time";
import { activeTeam, listEnquiries } from "@/server/queries/enquiries";
import { ButtonLink, EmptyState, PageHeader, TableSkeleton, filterClass } from "@/components/ui";
import { PriorityBadge, StageBadge } from "@/components/badges";
import { Pagination, str } from "@/components/lists/pagination";

export const metadata: Metadata = { title: "Enquiries" };

export default function EnquiriesPage({ searchParams }: PageProps<"/enquiries">) {
  return (
    <>
      <PageHeader
        title="Enquiries"
        actions={
          <>
            <ButtonLink href="/enquiries/pipeline" variant="secondary">Pipeline board</ButtonLink>
            <ButtonLink href="/enquiries/import" variant="secondary">Import from Excel</ButtonLink>
            <ButtonLink href="/enquiries/new">Add lead</ButtonLink>
          </>
        }
      />
      <Suspense fallback={<TableSkeleton />}>
        <EnquiryResults searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const QUICK_VIEWS: { label: string; params: Record<string, string> }[] = [
  { label: "All open", params: { stage: "open" } },
  { label: "My open", params: { stage: "open", assignee: "me" } },
  { label: "Follow-ups due today", params: { followUp: "today" } },
  { label: "Overdue follow-ups", params: { followUp: "overdue" } },
  { label: "Unassigned", params: { stage: "open", assignee: "none" } },
];

async function EnquiryResults({ searchParams }: { searchParams: PageProps<"/enquiries">["searchParams"] }) {
  const user = await requireUser("enquiry:view");
  const sp = await searchParams;
  const filters = {
    q: str(sp.q),
    stage: str(sp.stage),
    priority: str(sp.priority),
    source: str(sp.source),
    assignee: str(sp.assignee),
    followUp: str(sp.followUp),
  };
  const [{ rows, total, page, pageCount }, team] = await Promise.all([
    listEnquiries({ ...filters, page: Number(str(sp.page) ?? 1) || 1 }, user.id),
    activeTeam(),
  ]);
  const today = todayDbDate();
  const filtered = Object.values(filters).some(Boolean);
  const isView = (p: Record<string, string>) =>
    Object.entries(filters).every(([k, val]) => (p[k] ?? undefined) === val);

  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        {QUICK_VIEWS.map((v) => (
          <Link
            key={v.label}
            href={`/enquiries?${new URLSearchParams(v.params)}`}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${isView(v.params) ? "border-emerald-800 bg-emerald-800 text-white" : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"}`}
          >
            {v.label}
          </Link>
        ))}
      </div>
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <input name="q" defaultValue={filters.q} placeholder="Search ID, product or customer…" aria-label="Search enquiries" className={`${filterClass} min-w-48 max-w-xs flex-1`} />
        <select name="stage" defaultValue={filters.stage ?? ""} aria-label="Stage" className={filterClass}>
          <option value="">All stages</option>
          <option value="open">All open stages</option>
          {options(STAGE_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select name="assignee" defaultValue={filters.assignee ?? ""} aria-label="Assigned to" className={filterClass}>
          <option value="">Anyone</option>
          <option value="me">Me</option>
          <option value="none">Unassigned</option>
          {team.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <select name="priority" defaultValue={filters.priority ?? ""} aria-label="Priority" className={filterClass}>
          <option value="">Any priority</option>
          {options(PRIORITY_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select name="source" defaultValue={filters.source ?? ""} aria-label="Source" className={filterClass}>
          <option value="">Any source</option>
          {options(SOURCE_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {filters.followUp && <input type="hidden" name="followUp" value={filters.followUp} />}
        <button className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-stone-50">Filter</button>
        {filtered && <Link href="/enquiries" className="self-center px-2 text-sm text-stone-500 hover:text-stone-800">Clear</Link>}
      </form>

      {rows.length === 0 ? (
        <EmptyState title={filtered ? "No enquiries match those filters" : "No enquiries yet"} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-stone-100 text-sm">
            <thead className="bg-stone-50 text-left text-xs font-medium uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-3">Enquiry</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Stage</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Assigned to</th>
                <th className="px-4 py-3">Follow-up</th>
                <th className="px-4 py-3">Received</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((e) => {
                const open = e.stage !== "CONVERTED" && e.stage !== "LOST";
                const overdue = open && e.nextFollowUpOn && e.nextFollowUpOn < today;
                const dueToday = open && e.nextFollowUpOn && e.nextFollowUpOn.getTime() === today.getTime();
                return (
                  <tr key={e.id} className="hover:bg-stone-50">
                    <td className="max-w-xs px-4 py-3">
                      <Link href={`/enquiries/${e.id}`} className="block truncate font-medium text-stone-900 hover:text-emerald-800">{e.productInterest}</Link>
                      <div className="text-xs text-stone-500">{e.code} · {SOURCE_LABELS[e.source]}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/customers/${e.customer.id}`} className="hover:text-emerald-800">{e.customer.name}</Link>
                      {e.customer.businessName && <div className="text-xs text-stone-500">{e.customer.businessName}</div>}
                    </td>
                    <td className="px-4 py-3"><StageBadge stage={e.stage} /></td>
                    <td className="px-4 py-3"><PriorityBadge priority={e.priority} /></td>
                    <td className="px-4 py-3 whitespace-nowrap">{e.assignedTo?.name ?? <span className="text-stone-400">Unassigned</span>}</td>
                    <td className={`px-4 py-3 whitespace-nowrap ${overdue ? "font-medium text-red-600" : dueToday ? "font-medium text-amber-700" : ""}`}>
                      {open ? formatDbDate(e.nextFollowUpOn) : "—"}
                      {overdue && <span className="sr-only"> (overdue)</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatDate(e.receivedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pageCount={pageCount} total={total} params={filters} basePath="/enquiries" />
    </>
  );
}
