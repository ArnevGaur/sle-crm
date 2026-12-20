import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { storageReady } from "@/lib/storage";
import { saveRequirementAction } from "@/server/actions/requirements";
import { enquiriesForCustomer, productCatalogue } from "@/server/queries/requirements";
import { RequirementForm } from "@/components/forms/requirement-form";
import { PageHeader, Skeleton } from "@/components/ui";
import { str } from "@/components/lists/pagination";

export const metadata: Metadata = { title: "New requirement sheet" };

export default function NewRequirementPage({ searchParams }: PageProps<"/requirements/new">) {
  return (
    <div className="max-w-4xl">
      <PageHeader title="New requirement sheet" subtitle="Capture exactly what the customer needs so a quotation can be prepared from it." />
      <Suspense fallback={<Skeleton className="h-[800px]" />}>
        <NewRequirement searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewRequirement({ searchParams }: { searchParams: PageProps<"/requirements/new">["searchParams"] }) {
  await requireUser("requirement:edit");
  const sp = await searchParams;
  const enquiryId = str(sp.enquiryId);

  const enquiry = enquiryId
    ? await db.enquiry.findUnique({ where: { id: enquiryId }, select: { id: true, customerId: true, productInterest: true, productCategory: true, description: true } })
    : null;
  const customerId = enquiry?.customerId ?? str(sp.customerId);

  const [customer, enquiries, products] = await Promise.all([
    customerId
      ? db.customer.findUnique({
          where: { id: customerId },
          select: { id: true, code: true, name: true, phone: true, businessName: true, city: true, addressLine: true, state: true, pincode: true },
        })
      : null,
    customerId ? enquiriesForCustomer(customerId) : [],
    productCatalogue(),
  ]);

  // Default to the customer's most recent open enquiry so the sheet is linked by default.
  const defaultEnquiry = enquiry?.id ?? enquiries.find((e) => e.stage !== "CONVERTED" && e.stage !== "LOST")?.id ?? null;
  const address = customer ? [customer.addressLine, customer.city, customer.state, customer.pincode].filter(Boolean).join(", ") : "";

  return (
    <RequirementForm
      key={customer?.id ?? "none"}
      action={saveRequirementAction.bind(null, null)}
      customer={customer}
      lockCustomer={!!enquiry}
      onPickCustomer="/requirements/new"
      enquiries={enquiries}
      products={products.map((p) => ({ name: p.name, category: p.category }))}
      allowFiles={storageReady()}
      submitLabel="Save requirement sheet"
      cancelHref={enquiry ? `/enquiries/${enquiry.id}` : customer ? `/customers/${customer.id}` : "/requirements"}
      defaults={{
        enquiryId: defaultEnquiry,
        deliveryLocation: address || null,
        items: enquiry
          ? [{ productName: enquiry.productInterest, productCategory: enquiry.productCategory ?? "", quantity: "1", specifications: "" }]
          : undefined,
      }}
    />
  );
}
