import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { ORDER_STATUS_LABELS, options } from "@/lib/labels";
import { formatDbDate, todayDbDate } from "@/lib/time";
import { formatMoneyExact } from "@/lib/money";
import { listOrders } from "@/server/queries/orders";
import { EmptyState, PageHeader, TableSkeleton, filterClass } from "@/components/ui";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/badges";
import { Pagination, str } from "@/components/lists/pagination";
import { ViewTabs } from "@/components/lists/view-tabs";

export const metadata: Metadata = { title: "Orders" };

export default function OrdersPage({ searchParams }: PageProps<"/orders">) {
  return (
    <>
      <PageHeader title="Orders" subtitle="Orders are created from accepted quotations" />
      <Suspense fallback={<TableSkeleton />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/orders">["searchParams"] }) {
  await requireUser("order:view");
  const sp = await searchParams;
  const filters = { q: str(sp.q), status: str(sp.status) ?? "open", payment: str(sp.payment) };
  const { rows, total, page, pageCount, due } = await listOrders({ ...filters, page: Number(str(sp.page) ?? 1) || 1 });
  const today = todayDbDate();
  const views: { label: string; params: Record<string, string> }[] = [
    { label: "Open", params: { status: "open" } },
    { label: "Payment due", params: { status: "all", payment: "due" } },
    { label: "Dispatched", params: { status: "DISPATCHED" } },
    { label: "Completed", params: { status: "COMPLETED" } },
    { label: "All", params: { status: "all" } },
  ];
  const isView = (p: Record<string, string>) => p.status === filters.status && p.payment === filters.payment && !filters.q;

  return (
    <>
      <ViewTabs basePath="/orders" views={views} isActive={isView} />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <input name="q" defaultValue={filters.q} placeholder="Search order, customer, quotation or item" aria-label="Search orders" className={`${filterClass} min-w-48 max-w-sm flex-1`} />
        <select name="status" defaultValue={filters.status} aria-label="Status" className={filterClass}>
          <option value="open">Open</option>
          <option value="all">All statuses</option>
          {options(ORDER_STATUS_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select name="payment" defaultValue={filters.payment ?? ""} aria-label="Payment" className={filterClass}>
          <option value="">Any payment</option>
          <option value="due">Balance due</option>
          <option value="paid">Fully paid</option>
        </select>
        <button className="h-[38px] rounded-lg border border-stone-900/[0.14] bg-white px-3.5 text-sm font-medium transition-colors hover:bg-stone-50">Filter</button>
      </form>

      {due.length > 0 && (
        <p className="mb-4 text-sm text-stone-600">
          Balance due on these orders:{" "}
          {due.map((d, i) => (
            <span key={d.currency}>
              {i > 0 && " · "}
              <span className="font-medium text-stone-900 tabular-nums">{formatMoneyExact(d.amount, d.currency)}</span>
              <span className="text-stone-500"> across {d.orders} order{d.orders === 1 ? "" : "s"}</span>
            </span>
          ))}
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState title="No orders here">Open an accepted quotation and click “Create order”.</EmptyState>
      ) : (
        <div className="animate-rise overflow-x-auto rounded-2xl border border-stone-900/[0.08] bg-white">
          <table className="min-w-full divide-y divide-stone-100 text-sm">
            <thead className="bg-stone-50 text-left text-xs font-medium text-stone-500">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3 text-right">Value</th>
                <th className="px-4 py-3 text-right">Balance</th>
                <th className="px-4 py-3">Ordered</th>
                <th className="px-4 py-3">Delivery due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((r) => {
                const balance = r.status === "CANCELLED" ? 0 : Math.max(0, Number(r.orderValue) - Number(r.amountPaid));
                const late = r.expectedDeliveryOn && r.expectedDeliveryOn < today && ["CONFIRMED", "PAYMENT_PENDING", "PROCESSING", "DISPATCHED"].includes(r.status);
                return (
                  <tr key={r.id} className="relative transition-colors hover:bg-stone-50">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Link href={`/orders/${r.id}`} className="font-mono text-xs font-medium text-stone-900 hover:text-emerald-800 after:absolute after:inset-0">{r.code}</Link>
                      <div className="text-xs text-stone-500">{r._count.items} item{r._count.items === 1 ? "" : "s"}{r.quotation ? ` · ${r.quotation.code}` : ""}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/customers/${r.customer.id}`} className="relative z-10 hover:text-emerald-800">{r.customer.name}</Link>
                      {r.customer.businessName && <div className="text-xs text-stone-500">{r.customer.businessName}</div>}
                    </td>
                    <td className="px-4 py-3"><OrderStatusBadge status={r.status} /></td>
                    <td className="px-4 py-3"><PaymentStatusBadge status={r.paymentStatus} /></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">{formatMoneyExact(r.orderValue, r.currency)}</td>
                    <td className={`px-4 py-3 text-right whitespace-nowrap tabular-nums ${balance > 0 ? "font-medium text-stone-900" : "text-stone-400"}`}>
                      {balance > 0 ? formatMoneyExact(balance, r.currency) : "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatDbDate(r.orderedOn)}</td>
                    <td className={`px-4 py-3 whitespace-nowrap ${late ? "font-medium text-red-600" : ""}`}>
                      {formatDbDate(r.expectedDeliveryOn)}{late ? " (late)" : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pageCount={pageCount} total={total} params={filters} basePath="/orders" />
    </>
  );
}
