import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { PAYMENT_METHOD_LABELS, PAYMENT_TYPE_LABELS, options } from "@/lib/labels";
import { dbDateToKey, formatDbDate, todayDbDate } from "@/lib/time";
import { formatMoneyExact } from "@/lib/money";
import { listPayments } from "@/server/queries/orders";
import { EmptyState, PageHeader, TableSkeleton, cx, filterClass } from "@/components/ui";
import { Pagination, str } from "@/components/lists/pagination";
import { ViewTabs } from "@/components/lists/view-tabs";

export const metadata: Metadata = { title: "Payments" };

export default function PaymentsPage({ searchParams }: PageProps<"/payments">) {
  return (
    <>
      <PageHeader title="Payments" subtitle="Every payment and refund recorded against orders" />
      <Suspense fallback={<TableSkeleton />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
}

async function Results({ searchParams }: { searchParams: PageProps<"/payments">["searchParams"] }) {
  await requireUser("order:view");
  const sp = await searchParams;
  const thisMonth = dbDateToKey(todayDbDate()).slice(0, 7);
  const [y, m] = thisMonth.split("-").map(Number);
  const lastMonth = dbDateToKey(new Date(Date.UTC(y, m - 2, 1))).slice(0, 7);
  const filters = { month: str(sp.month) ?? thisMonth, type: str(sp.type), method: str(sp.method) };
  const month = filters.month === "all" ? undefined : filters.month;
  const { rows, total, page, pageCount, totals } = await listPayments({ ...filters, month, page: Number(str(sp.page) ?? 1) || 1 });
  const views: { label: string; params: Record<string, string> }[] = [
    { label: monthLabel(thisMonth), params: { month: thisMonth } },
    { label: monthLabel(lastMonth), params: { month: lastMonth } },
    { label: "Refunds", params: { month: "all", type: "REFUND" } },
    { label: "All time", params: { month: "all" } },
  ];
  const isView = (p: Record<string, string>) => p.month === filters.month && p.type === filters.type && !filters.method;

  return (
    <>
      <ViewTabs basePath="/payments" views={views} isActive={isView} />
      <form className="mb-4 flex flex-wrap gap-2">
        <input type="month" name="month" defaultValue={month ?? ""} aria-label="Month" className={filterClass} />
        <select name="type" defaultValue={filters.type ?? ""} aria-label="Type" className={filterClass}>
          <option value="">Any type</option>
          {options(PAYMENT_TYPE_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select name="method" defaultValue={filters.method ?? ""} aria-label="Method" className={filterClass}>
          <option value="">Any method</option>
          {options(PAYMENT_METHOD_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <button className="h-[38px] rounded-lg border border-stone-900/[0.14] bg-white px-3.5 text-sm font-medium transition-colors hover:bg-stone-50">Filter</button>
      </form>

      <div className="mb-6 flex flex-wrap gap-4">
        {(totals.length ? totals : [{ currency: "INR", amount: 0 }]).map((t) => (
          <div key={t.currency} className="min-w-56 rounded-2xl border border-stone-900/[0.08] bg-white px-5 py-4">
            <p className="text-sm text-stone-500">Net received{month ? ` in ${monthLabel(month)}` : ""}{totals.length > 1 ? ` (${t.currency})` : ""}</p>
            <p className="mt-2 text-[28px] leading-8 tabular-nums text-stone-900">{formatMoneyExact(t.amount, t.currency)}</p>
          </div>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No payments here">Payments are recorded from an order’s page.</EmptyState>
      ) : (
        <div className="animate-rise overflow-x-auto rounded-2xl border border-stone-900/[0.08] bg-white">
          <table className="min-w-full divide-y divide-stone-100 text-sm">
            <thead className="bg-stone-50 text-left text-xs font-medium text-stone-500">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Recorded by</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((p) => (
                <tr key={p.id} className="relative transition-colors hover:bg-stone-50">
                  <td className="px-4 py-3 whitespace-nowrap">{formatDbDate(p.paidOn)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <Link href={`/orders/${p.order.id}`} className="font-mono text-xs font-medium text-stone-900 hover:text-emerald-800 after:absolute after:inset-0">{p.order.code}</Link>
                  </td>
                  <td className="px-4 py-3"><Link href={`/customers/${p.order.customer.id}`} className="relative z-10 hover:text-emerald-800">{p.order.customer.name}</Link></td>
                  <td className="px-4 py-3 whitespace-nowrap">{PAYMENT_TYPE_LABELS[p.type]}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{PAYMENT_METHOD_LABELS[p.method]}</td>
                  <td className="px-4 py-3 font-mono text-xs">{p.reference ?? "—"}</td>
                  <td className={cx("px-4 py-3 text-right whitespace-nowrap tabular-nums", p.type === "REFUND" ? "text-red-700" : "text-stone-900")}>
                    {p.type === "REFUND" ? "− " : ""}{formatMoneyExact(p.amount, p.order.currency)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{p.recordedBy?.name ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pageCount={pageCount} total={total} params={filters} basePath="/payments" />
    </>
  );
}
