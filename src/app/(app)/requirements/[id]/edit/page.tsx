import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { dbDateToKey } from "@/lib/time";
import { saveRequirementAction } from "@/server/actions/requirements";
import { enquiriesForCustomer, getRequirement, productCatalogue } from "@/server/queries/requirements";
import { RequirementForm } from "@/components/forms/requirement-form";
import { PageHeader, Skeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Edit requirement sheet" };

export default function EditRequirementPage({ params }: PageProps<"/requirements/[id]/edit">) {
  return (
    <div className="max-w-4xl">
      <Suspense fallback={<Skeleton className="h-[800px]" />}>
        <EditRequirement params={params} />
      </Suspense>
    </div>
  );
}

async function EditRequirement({ params }: { params: PageProps<"/requirements/[id]/edit">["params"] }) {
  await requireUser("requirement:edit");
  const { id } = await params;
  const r = await getRequirement(id);
  if (!r) notFound();
  const [enquiries, products] = await Promise.all([enquiriesForCustomer(r.customer.id), productCatalogue()]);

  return (
    <>
      <PageHeader title={`Edit ${r.code}`} subtitle="Photos and files are managed on the sheet itself." />
      <RequirementForm
        action={saveRequirementAction.bind(null, r.id)}
        customer={r.customer}
        lockCustomer
        enquiries={enquiries}
        products={products.map((p) => ({ name: p.name, category: p.category }))}
        allowFiles={false}
        submitLabel="Save changes"
        cancelHref={`/requirements/${r.id}`}
        defaults={{
          enquiryId: r.enquiry?.id ?? null,
          customization: r.customization,
          deliveryLocation: r.deliveryLocation,
          expectedDeliveryOn: r.expectedDeliveryOn ? dbDateToKey(r.expectedDeliveryOn) : null,
          budget: r.budget === null ? null : r.budget.toString(),
          remarks: r.remarks,
          items: r.items.map((i) => ({
            productName: i.productName,
            productCategory: i.productCategory ?? "",
            quantity: String(i.quantity),
            specifications: i.specifications ?? "",
          })),
        }}
      />
    </>
  );
}
