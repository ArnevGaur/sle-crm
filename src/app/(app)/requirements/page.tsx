import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { formatDate, formatDbDate } from "@/lib/time";
import { formatMoney } from "@/lib/money";
import { currencyForCustomer } from "@/lib/currency";
import { listRequirements } from "@/server/queries/requirements";
import { ButtonLink, EmptyState, PageHeader, TableSkeleton, filterClass } from "@/components/ui";
import { Pagination, str } from "@/components/lists/pagination";

export const metadata: Metadata = { title: "Requirement sheets" };

export default function RequirementsPage({ searchParams }: PageProps<"/requirements">) {
  return (
    <>
      <PageHeader
        title="Requirement sheets"
        subtitle="What each customer wants: products, quantities, specs, photos, delivery and budget."
        actions={<ButtonLink href="/requirements/new">New requirement sheet</ButtonLink>}
      />
      <Suspense fallback={<TableSkeleton />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/requirements">["searchParams"] }) {
  await requireUser("requirement:view");
  const sp = await searchParams;
  const q = str(sp.q);
  const { rows, total, page, pageCount } = await listRequirements({ q, page: Number(str(sp.page) ?? 1) || 1 });

  return (
    <>
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <input name="q" defaultValue={q} placeholder="Search ID, customer, enquiry or product…" aria-label="Search requirement sheets" className={`${filterClass} min-w-48 max-w-sm flex-1`} />
        <button className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-stone-50">Search</button>
        {q && <Link href="/requirements" className="self-center px-2 text-sm text-stone-500 hover:text-stone-800">Clear</Link>}
      </form>

      {rows.length === 0 ? (
        <EmptyState title={q ? "No requirement sheets match" : "No requirement sheets yet"}>
          {!q && "Open an enquiry and click “Add requirement sheet”, or start one here."}
        </EmptyState>
      ) : (
        <div className="animate-rise overflow-x-auto rounded-2xl border border-stone-900/[0.08] bg-white">
          <table className="min-w-full divide-y divide-stone-100 text-sm">
            <thead className="bg-stone-50 text-left text-xs font-medium text-stone-500">
              <tr>
                <th className="px-4 py-3">Sheet</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Products</th>
                <th className="px-4 py-3">Delivery by</th>
                <th className="px-4 py-3 text-right">Budget</th>
                <th className="px-4 py-3">Quotes</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((r) => (
                <tr key={r.id} className="relative transition-colors hover:bg-stone-50">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <Link href={`/requirements/${r.id}`} className="font-mono text-xs font-medium text-stone-900 hover:text-emerald-800 after:absolute after:inset-0">{r.code}</Link>
                    {r.enquiry && <div className="text-xs text-stone-500">for {r.enquiry.code}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <Link href={`/customers/${r.customer.id}`} className="relative z-10 hover:text-emerald-800">{r.customer.name}</Link>
                    {r.customer.businessName && <div className="text-xs text-stone-500">{r.customer.businessName}</div>}
                  </td>
                  <td className="max-w-xs px-4 py-3">
                    <Link href={`/requirements/${r.id}`} className="block truncate text-stone-900 hover:text-emerald-800">
                      {r.items.map((i) => `${i.productName} × ${i.quantity}`).join(", ")}
                    </Link>
                    <div className="text-xs text-stone-500">
                      {r._count.items > 3 ? `+${r._count.items - 3} more · ` : ""}
                      {r._count.attachments ? `${r._count.attachments} file${r._count.attachments === 1 ? "" : "s"}` : "no files"}
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDbDate(r.expectedDeliveryOn)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">{formatMoney(r.budget, currencyForCustomer(r.customer))}</td>
                  <td className="px-4 py-3">{r._count.quotations || <span className="text-stone-400">—</span>}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDate(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pageCount={pageCount} total={total} params={{ q }} basePath="/requirements" />
    </>
  );
}
