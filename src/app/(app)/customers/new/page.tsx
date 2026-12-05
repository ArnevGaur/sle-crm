import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { createCustomerAction } from "@/server/actions/customers";
import { CustomerForm } from "@/components/forms/customer-form";
import { PageHeader, Skeleton } from "@/components/ui";

export const metadata: Metadata = { title: "New customer" };

export default function NewCustomerPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="New customer" subtitle="A unique customer ID is generated when you save." />
      <Suspense fallback={<Skeleton className="h-[600px]" />}>
        <Gate>
          <CustomerForm action={createCustomerAction} submitLabel="Create customer" cancelHref="/customers" />
        </Gate>
      </Suspense>
    </div>
  );
}

async function Gate({ children }: { children: React.ReactNode }) {
  await requireUser("customer:edit");
  return children;
}
