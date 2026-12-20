import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { dbDateToKey } from "@/lib/time";
import { saveQuotationAction } from "@/server/actions/quotations";
import { getQuotation } from "@/server/queries/quotations";
import { customerLinks, quoteProducts, termsByCurrency } from "@/server/queries/quotation-form";
import { getCompanySettings } from "@/server/settings";
import { asCurrency } from "@/lib/currency";
import { QuotationForm } from "@/components/forms/quotation-form";
import { PageHeader, Skeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Edit quotation" };

export default function EditQuotationPage({ params }: PageProps<"/quotations/[id]/edit">) {
  return (
    <div className="max-w-5xl">
      <Suspense fallback={<Skeleton className="h-[900px]" />}>
        <EditQuotation params={params} />
      </Suspense>
    </div>
  );
}

async function EditQuotation({ params }: { params: PageProps<"/quotations/[id]/edit">["params"] }) {
  const user = await requireUser("quotation:edit");
  const q = await getQuotation((await params).id);
  if (!q) notFound();
  if (q.status !== "DRAFT" && q.status !== "PENDING_APPROVAL") redirect(`/quotations/${q.id}`);
  const [links, products, settings] = await Promise.all([customerLinks(q.customerId), quoteProducts(), getCompanySettings()]);
  const resetsApproval = q.status === "PENDING_APPROVAL" || q.approvedById;

  return (
    <>
      <PageHeader
        title={`Edit ${q.code}`}
        subtitle={resetsApproval ? "Saving changes withdraws the current approval request or approval; it will need approving again." : undefined}
      />
      <QuotationForm
        action={saveQuotationAction.bind(null, q.id)}
        customer={q.customer}
        lockCustomer
        enquiries={links.enquiries}
        sheets={links.sheets}
        products={products}
        submitLabel="Save changes"
        cancelHref={`/quotations/${q.id}`}
        approvalNote={can(user.role, "quotation:approve") ? undefined : "Management must approve before it goes to the customer."}
        defaultTerms={termsByCurrency(settings)}
        defaults={{
          currency: asCurrency(q.currency),
          enquiryId: q.enquiryId,
          requirementSheetId: q.requirementSheetId,
          issuedOn: dbDateToKey(q.issuedOn),
          validUntil: q.validUntil ? dbDateToKey(q.validUntil) : null,
          shipping: Number(q.shipping) ? q.shipping.toString() : "",
          terms: q.terms,
          notes: q.notes,
          items: q.items.map((i) => ({
            productId: i.productId,
            description: i.description,
            quantity: String(i.quantity),
            unitPrice: i.unitPrice.toString(),
            discount: Number(i.discountAmount) ? i.discountAmount.toString() : "",
            taxRatePct: i.taxRatePct.toString(),
            imageUrl: i.imageUrl,
          })),
        }}
      />
    </>
  );
}
