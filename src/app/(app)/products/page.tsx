import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { formatMoneyExact } from "@/lib/money";
import { imageSrc } from "@/lib/quote-image";
import { Badge, ButtonLink, EmptyState, PageHeader, TableSkeleton, filterClass } from "@/components/ui";
import { str } from "@/components/lists/pagination";

export const metadata: Metadata = { title: "Products" };

export default function ProductsPage({ searchParams }: PageProps<"/products">) {
  return (
    <>
      <PageHeader title="Products" subtitle="The catalogue used to fill in prices and tax on quotations. Add an AED price to products you sell in the UAE." />
      <Suspense fallback={<TableSkeleton />}>
        <Products searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Products({ searchParams }: { searchParams: PageProps<"/products">["searchParams"] }) {
  const user = await requireUser("product:view");
  const canManage = can(user.role, "product:manage");
  const q = str((await searchParams).q);
  const rows = await db.product.findMany({
    where: q
      ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { sku: { contains: q, mode: "insensitive" } }, { category: { contains: q, mode: "insensitive" } }] }
      : {},
    orderBy: [{ active: "desc" }, { name: "asc" }],
    take: 500,
  });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <form className="flex gap-2" role="search">
          <input name="q" defaultValue={q} placeholder="Search name, SKU or category…" aria-label="Search products" className={`${filterClass} min-w-64`} />
          <button className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-stone-50">Search</button>
        </form>
        {canManage && <ButtonLink href="/products/new">Add product</ButtonLink>}
      </div>
      {rows.length === 0 ? (
        <EmptyState title={q ? "No products match" : "No products yet"} />
      ) : (
        <div className="animate-rise overflow-x-auto rounded-2xl border border-stone-900/[0.08] bg-white">
          <table className="min-w-full divide-y divide-stone-100 text-sm">
            <thead className="bg-stone-50 text-left text-xs font-medium text-stone-500">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">INR (excl. GST)</th>
                <th className="px-4 py-3 text-right">GST</th>
                <th className="px-4 py-3 text-right">AED (excl. VAT)</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((p) => (
                <tr key={p.id} className={`relative transition-colors hover:bg-stone-50 ${p.active ? "" : "text-stone-400"}`}>
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-3">
                      <span className={`size-10 shrink-0 overflow-hidden rounded-md border border-stone-900/[0.06] bg-stone-50 ${p.active ? "" : "opacity-50"}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- Shopify CDN or private upload */}
                        {p.imageUrl && <img src={imageSrc(p.imageUrl, { width: 96 })!} alt="" loading="lazy" className="size-full object-cover" />}
                      </span>
                      <span>
                        {canManage ? <Link href={`/products/${p.id}`} className="font-medium hover:text-emerald-800 after:absolute after:inset-0">{p.name}</Link> : <span className="font-medium">{p.name}</span>}
                        {!p.active && <span className="ml-2"><Badge className="bg-white text-stone-500 ring-stone-900/10">Inactive</Badge></span>}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{p.sku ?? "—"}</td>
                  <td className="px-4 py-3">{p.category ?? "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoneyExact(p.unitPrice)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{Number(p.taxRatePct)}%</td>
                  <td className="px-4 py-3 text-right tabular-nums">{p.unitPriceAed === null ? <span className="text-stone-400">—</span> : formatMoneyExact(p.unitPriceAed, "AED")}</td>
                  <td className="px-4 py-3 text-right">{canManage && <Link href={`/products/${p.id}`} className="relative z-10 text-xs font-medium text-emerald-800 hover:underline">Edit</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
