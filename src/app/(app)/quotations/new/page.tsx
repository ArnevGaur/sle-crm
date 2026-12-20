import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { saveQuotationAction } from "@/server/actions/quotations";
import { customerLinks, linesFromRequirement, newQuoteDates, quoteProducts, termsByCurrency } from "@/server/queries/quotation-form";
import { CURRENCY_INFO, currencyForCustomer, isCurrency, type Currency } from "@/lib/currency";
import { QuotationForm } from "@/components/forms/quotation-form";
import { PageHeader, Skeleton } from "@/components/ui";
import { str } from "@/components/lists/pagination";

export const metadata: Metadata = { title: "New quotation" };

export default function NewQuotationPage({ searchParams }: PageProps<"/quotations/new">) {
  return (
    <div className="max-w-5xl">
      <PageHeader title="New quotation" />
      <Suspense fallback={<Skeleton className="h-[900px]" />}>
        <NewQuotation searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewQuotation({ searchParams }: { searchParams: PageProps<"/quotations/new">["searchParams"] }) {
  const user = await requireUser("quotation:edit");
  const sp = await searchParams;
  const requirementId = str(sp.requirementId);
  const sheetRef = requirementId ? await db.requirementSheet.findUnique({ where: { id: requirementId }, select: { id: true, customerId: true } }) : null;
  const enquiryParam = str(sp.enquiryId);
  const enquiry = !sheetRef && enquiryParam
    ? await db.enquiry.findUnique({ where: { id: enquiryParam }, select: { id: true, customerId: true, productInterest: true } })
    : null;
  const customerId = sheetRef?.customerId ?? enquiry?.customerId ?? str(sp.customerId);

  const [customer, links, products, dates] = await Promise.all([
    customerId
      ? db.customer.findUnique({ where: { id: customerId }, select: { id: true, code: true, name: true, phone: true, businessName: true, city: true, state: true, country: true } })
      : null,
    customerId ? customerLinks(customerId) : { enquiries: [], sheets: [] },
    quoteProducts(),
    newQuoteDates(),
  ]);

  // UAE customers default to AED; ?currency= overrides.
  const currency: Currency = isCurrency(sp.currency) ? sp.currency : customer ? currencyForCustomer(customer) : "INR";
  const fromSheet = sheetRef ? await linesFromRequirement(sheetRef.id, currency) : null;
  const enquiryId =
    fromSheet?.enquiryId ?? enquiry?.id ?? links.enquiries.find((e) => e.stage !== "CONVERTED" && e.stage !== "LOST")?.id ?? null;
  // Without an explicit sheet, start from the newest sheet for the chosen enquiry.
  const sheetId = sheetRef?.id ?? links.sheets.find((s) => s.enquiryId && s.enquiryId === enquiryId)?.id ?? null;
  const lines = fromSheet?.lines ?? (sheetId ? (await linesFromRequirement(sheetId, currency))?.lines : undefined);
  const terms = termsByCurrency(dates.settings);
  const approver = can(user.role, "quotation:approve");

  return (
    <QuotationForm
      key={customer?.id ?? "none"}
      action={saveQuotationAction.bind(null, null)}
      customer={customer}
      lockCustomer={!!(sheetRef || enquiry)}
      onPickCustomer="/quotations/new"
      enquiries={links.enquiries}
      sheets={links.sheets}
      products={products}
      submitLabel="Save draft"
      cancelHref={sheetRef ? `/requirements/${sheetRef.id}` : enquiry ? `/enquiries/${enquiry.id}` : "/quotations"}
      approvalNote={approver ? undefined : "After saving, send it for approval. Management must approve before it goes to the customer."}
      defaultTerms={terms}
      defaults={{
        currency,
        enquiryId,
        requirementSheetId: sheetId,
        issuedOn: dates.issuedOn,
        validUntil: dates.validUntil,
        terms: terms[currency],
        items: lines ?? (enquiry ? [{ productId: null, description: enquiry.productInterest, quantity: "1", unitPrice: "", discount: "", taxRatePct: String(CURRENCY_INFO[currency].defaultRate) }] : undefined),
      }}
    />
  );
}
