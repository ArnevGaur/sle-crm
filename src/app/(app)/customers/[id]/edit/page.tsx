import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { updateCustomerAction } from "@/server/actions/customers";
import { CustomerForm } from "@/components/forms/customer-form";
import { PageHeader, Skeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Edit customer" };

export default function EditCustomerPage({ params }: PageProps<"/customers/[id]/edit">) {
  return (
    <div className="max-w-3xl">
      <Suspense fallback={<Skeleton className="h-[600px]" />}>
        <EditCustomer params={params} />
      </Suspense>
    </div>
  );
}

async function EditCustomer({ params }: { params: PageProps<"/customers/[id]/edit">["params"] }) {
  await requireUser("customer:edit");
  const { id } = await params;
  const c = await db.customer.findUnique({ where: { id } });
  if (!c) notFound();
  return (
    <>
      <PageHeader title={`Edit ${c.name}`} subtitle={c.code} />
      <CustomerForm
        action={updateCustomerAction.bind(null, c.id)}
        submitLabel="Save changes"
        cancelHref={`/customers/${c.id}`}
        defaults={{
          name: c.name,
          phone: c.phone,
          altPhone: c.altPhone,
          email: c.email,
          businessName: c.businessName,
          gstin: c.gstin,
          addressLine: c.addressLine,
          city: c.city,
          state: c.state,
          country: c.country,
          pincode: c.pincode,
          category: c.category,
          source: c.source,
          notes: c.notes,
          emailOptIn: c.emailOptIn,
          whatsappOptIn: c.whatsappOptIn,
        }}
      />
    </>
  );
}
