import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { toDateTimeLocalValue } from "@/lib/time";
import { createEnquiryAction } from "@/server/actions/enquiries";
import { activeTeam } from "@/server/queries/enquiries";
import { EnquiryForm } from "@/components/forms/enquiry-form";
import { ButtonLink, PageHeader, Skeleton } from "@/components/ui";
import { str } from "@/components/lists/pagination";

export const metadata: Metadata = { title: "Add lead" };

export default function NewEnquiryPage({ searchParams }: PageProps<"/enquiries/new">) {
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Add lead"
        subtitle="Enter the person's details and what they're looking for. If they're already a customer, switch to “Existing customer”."
        actions={<ButtonLink href="/enquiries/import" variant="secondary">Import from Excel</ButtonLink>}
      />
      <Suspense fallback={<Skeleton className="h-[700px]" />}>
        <NewEnquiry searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewEnquiry({ searchParams }: { searchParams: PageProps<"/enquiries/new">["searchParams"] }) {
  const user = await requireUser("enquiry:edit");
  const customerId = str((await searchParams).customerId);
  const [team, customer] = await Promise.all([
    activeTeam(),
    customerId
      ? db.customer.findUnique({ where: { id: customerId }, select: { id: true, code: true, name: true, phone: true, businessName: true, city: true } })
      : null,
  ]);
  const meAssignable = team.some((t) => t.id === user.id);
  return (
    <EnquiryForm
      action={createEnquiryAction}
      team={team}
      customer={customer}
      allowNewCustomer
      submitLabel="Save lead"
      cancelHref={customer ? `/customers/${customer.id}` : "/enquiries"}
      defaults={{ receivedAt: toDateTimeLocalValue(new Date()), assignedToId: meAssignable ? user.id : null }}
    />
  );
}
