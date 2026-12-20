import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { CATEGORY_LABELS, SOURCE_LABELS, options } from "@/lib/labels";
import { formatDate } from "@/lib/time";
import { listCustomers } from "@/server/queries/customers";
import { ButtonLink, EmptyState, PageHeader, TableSkeleton, filterClass } from "@/components/ui";
import { Pagination, str } from "@/components/lists/pagination";

export const metadata: Metadata = { title: "Customers" };

export default function CustomersPage({ searchParams }: PageProps<"/customers">) {
  return (
    <>
      <PageHeader
        title="Customers"
        subtitle="Search by name, phone, email, business, city or customer ID."
        actions={<ButtonLink href="/customers/new">New customer</ButtonLink>}
      />
      <Suspense fallback={<TableSkeleton />}>
        <CustomerResults searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function CustomerResults({ searchParams }: { searchParams: PageProps<"/customers">["searchParams"] }) {
  const user = await requireUser("customer:view");
  const sp = await searchParams;
  const filters = { q: str(sp.q), category: str(sp.category), source: str(sp.source) };
  const { rows, total, page, pageCount } = await listCustomers({ ...filters, page: Number(str(sp.page) ?? 1) || 1 });
  const filtered = Object.values(filters).some(Boolean);

  return (
    <>
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <input name="q" defaultValue={filters.q} placeholder="Search customers…" aria-label="Search customers" className={`${filterClass} min-w-48 max-w-sm flex-1`} />
        <select name="category" defaultValue={filters.category ?? ""} aria-label="Category" className={filterClass}>
          <option value="">All categories</option>
          {options(CATEGORY_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select name="source" defaultValue={filters.source ?? ""} aria-label="Source" className={filterClass}>
          <option value="">All sources</option>
          {options(SOURCE_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <button className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-stone-50">Search</button>
        {filtered && <Link href="/customers" className="self-center px-2 text-sm text-stone-500 hover:text-stone-800">Clear</Link>}
      </form>

      {rows.length === 0 ? (
        <EmptyState title={filtered ? "No customers match those filters" : "No customers yet"}>
          {!filtered && can(user.role, "customer:edit") && <p>Add your first customer, or create an enquiry and add the customer from there.</p>}
        </EmptyState>
      ) : (
        <div className="animate-rise overflow-x-auto rounded-2xl border border-stone-900/[0.08] bg-white">
          <table className="min-w-full divide-y divide-stone-100 text-sm">
            <thead className="bg-stone-50 text-left text-xs font-medium text-stone-500">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">City</th>
                <th className="px-4 py-3 text-right">Enquiries</th>
                <th className="px-4 py-3">Last interaction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((c) => (
                <tr key={c.id} className="relative transition-colors hover:bg-stone-50">
                  <td className="px-4 py-3">
                    <Link href={`/customers/${c.id}`} className="font-medium text-stone-900 hover:text-emerald-800 after:absolute after:inset-0">{c.name}</Link>
                    <div className="text-xs text-stone-500">{c.code}{c.businessName ? ` · ${c.businessName}` : ""}</div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{c.phone}</td>
                  <td className="px-4 py-3">{CATEGORY_LABELS[c.category]}</td>
                  <td className="px-4 py-3">{SOURCE_LABELS[c.source]}</td>
                  <td className="px-4 py-3">{c.city ?? "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{c._count.enquiries}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDate(c.lastInteractionAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pageCount={pageCount} total={total} params={filters} basePath="/customers" />
    </>
  );
}
