import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { saveProductAction } from "@/server/actions/products";
import { ProductForm } from "@/components/forms/product-form";
import { PageHeader, Skeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Add product" };

export default function NewProductPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Add product" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <NewProduct />
      </Suspense>
    </div>
  );
}

async function NewProduct() {
  await requireUser("product:manage");
  return <ProductForm action={saveProductAction.bind(null, null)} defaults={{}} submitLabel="Add product" />;
}
