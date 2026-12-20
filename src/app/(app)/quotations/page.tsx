import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { QUOTATION_STATUS_LABELS, options } from "@/lib/labels";
import { formatDbDate, todayDbDate } from "@/lib/time";
import { formatMoneyExact } from "@/lib/money";
import { listQuotations } from "@/server/queries/quotations";
import { ButtonLink, EmptyState, PageHeader, TableSkeleton, filterClass } from "@/components/ui";
import { QuotationStatusBadge } from "@/components/badges";
import { Pagination, str } from "@/components/lists/pagination";
import { ViewTabs } from "@/components/lists/view-tabs";

export const metadata: Metadata = { title: "Quotations" };

export default function QuotationsPage({ searchParams }: PageProps<"/quotations">) {
  return (
    <>
      <PageHeader title="Quotations" actions={<ButtonLink href="/quotations/new">New quotation</ButtonLink>} />
      <Suspense fallback={<TableSkeleton />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/quotations">["searchParams"] }) {
  const user = await requireUser("quotation:view");
  const sp = await searchParams;
  const filters = { q: str(sp.q), status: str(sp.status) ?? "active", mine: str(sp.mine) };
  const { rows, total, page, pageCount } = await listQuotations({ ...filters, mine: filters.mine === "1", page: Number(str(sp.page) ?? 1) || 1 }, user.id);
  const today = todayDbDate();
  const views: { label: string; params: Record<string, string> }[] = [
    { label: "All current", params: { status: "active" } },
    ...(can(user.role, "quotation:approve") ? [{ label: "Awaiting my approval", params: { status: "approval" } }] : [{ label: "Pending approval", params: { status: "approval" } }]),
    { label: "Sent, awaiting reply", params: { status: "open" } },
    { label: "Accepted", params: { status: "ACCEPTED" } },
    { label: "My quotations", params: { status: "active", mine: "1" } },
  ];
  const isView = (p: Record<string, string>) => p.status === filters.status && (p.mine ?? undefined) === filters.mine && !filters.q;

  return (
    <>
      <ViewTabs basePath="/quotations" views={views} isActive={isView} />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <input name="q" defaultValue={filters.q} placeholder="Search ID, customer, enquiry or item…" aria-label="Search quotations" className={`${filterClass} min-w-48 max-w-sm flex-1`} />
        <select name="status" defaultValue={filters.status} aria-label="Status" className={filterClass}>
          <option value="active">All current</option>
          <option value="all">Everything (incl. revised)</option>
          {options(QUOTATION_STATUS_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <button className="h-[38px] rounded-lg border border-stone-900/[0.14] bg-white px-3.5 text-sm font-medium transition-colors hover:bg-stone-50">Filter</button>
      </form>

      {rows.length === 0 ? (
        <EmptyState title="No quotations here">Open a requirement sheet or enquiry and click “Create quotation”, or start one here.</EmptyState>
      ) : (
        <div className="animate-rise overflow-x-auto rounded-2xl border border-stone-900/[0.08] bg-white">
          <table className="min-w-full divide-y divide-stone-100 text-sm">
            <thead className="bg-stone-50 text-left text-xs font-medium text-stone-500">
              <tr>
                <th className="px-4 py-3">Quotation</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Valid until</th>
                <th className="px-4 py-3">Prepared by</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((r) => {
                const expired = r.validUntil && r.validUntil < today && (r.status === "SENT" || r.status === "VIEWED");
                return (
                  <tr key={r.id} className="relative transition-colors hover:bg-stone-50">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Link href={`/quotations/${r.id}`} className="font-mono text-xs font-medium text-stone-900 hover:text-emerald-800 after:absolute after:inset-0">{r.code}</Link>
                      <div className="text-xs text-stone-500">{r._count.items} item{r._count.items === 1 ? "" : "s"}{r.enquiry ? ` · ${r.enquiry.code}` : ""}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/customers/${r.customer.id}`} className="relative z-10 hover:text-emerald-800">{r.customer.name}</Link>
                      {r.customer.businessName && <div className="text-xs text-stone-500">{r.customer.businessName}</div>}
                    </td>
                    <td className="px-4 py-3"><QuotationStatusBadge status={r.status} approved={!!r.approvedById} /></td>
                    <td className="px-4 py-3 text-right font-medium whitespace-nowrap tabular-nums">{formatMoneyExact(r.grandTotal, r.currency)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatDbDate(r.issuedOn)}</td>
                    <td className={`px-4 py-3 whitespace-nowrap ${expired ? "font-medium text-red-600" : ""}`}>{formatDbDate(r.validUntil)}{expired ? " (expired)" : ""}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{r.createdBy?.name ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pageCount={pageCount} total={total} params={filters} basePath="/quotations" />
    </>
  );
}
