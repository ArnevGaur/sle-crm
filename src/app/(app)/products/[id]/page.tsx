import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { saveProductAction } from "@/server/actions/products";
import { ProductForm } from "@/components/forms/product-form";
import { PageHeader, Skeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Edit product" };

export default function EditProductPage({ params }: PageProps<"/products/[id]">) {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Edit product" subtitle="Price changes apply to new quotations; existing quotations keep their prices." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <EditProduct params={params} />
      </Suspense>
    </div>
  );
}

async function EditProduct({ params }: { params: PageProps<"/products/[id]">["params"] }) {
  await requireUser("product:manage");
  const p = await db.product.findUnique({ where: { id: (await params).id } });
  if (!p) notFound();
  return (
    <ProductForm
      action={saveProductAction.bind(null, p.id)}
      submitLabel="Save product"
      defaults={{ name: p.name, sku: p.sku, category: p.category, description: p.description, unitPrice: p.unitPrice.toString(), unitPriceAed: p.unitPriceAed?.toString() ?? null, taxRatePct: p.taxRatePct.toString(), imageUrl: p.imageUrl, active: p.active }}
    />
  );
}
