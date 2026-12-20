import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { io } from "next/cache";
import { formatDbDate, todayDbDate } from "@/lib/time";
import { isCustomerVisit, quotationByToken, recordCustomerView } from "@/server/quotation-share";
import { QuotationDocument } from "@/components/quotation-document";
import { Skeleton } from "@/components/ui";

export const metadata: Metadata = {
  title: "Quotation",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function SharedQuotationPage({ params }: PageProps<"/q/[token]">) {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      <Suspense fallback={<Skeleton className="h-[900px]" />}>
        <SharedQuotation params={params} />
      </Suspense>
    </main>
  );
}

async function SharedQuotation({ params }: { params: PageProps<"/q/[token]">["params"] }) {
  const { token } = await params;
  await io(); // render per request: database reads and "today" must not be prerendered
  const customerVisit = await isCustomerVisit();
  const found = await quotationByToken(token);
  if (!found) notFound();
  const { q, doc } = found;
  if (customerVisit) after(() => recordCustomerView(q.id).catch((e) => console.error("[quote view]", e)));

  const newer = q.status === "REVISED" && q.nextVersion?.shareToken && !["DRAFT", "PENDING_APPROVAL"].includes(q.nextVersion.status) ? q.nextVersion.shareToken : null;
  const expired = q.validUntil && q.validUntil < todayDbDate() && !["ACCEPTED", "REVISED"].includes(q.status);

  return (
    <>
      {q.status === "REVISED" && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          This quotation has been replaced by a newer version.{" "}
          {newer && <a href={`/q/${newer}`} className="font-medium underline">View the latest quotation</a>}
        </div>
      )}
      {expired && (
        <div className="mb-4 rounded-lg border border-stone-200 bg-stone-100 px-4 py-3 text-sm text-stone-700">
          This quotation was valid until {formatDbDate(q.validUntil)}. Please contact us for updated prices.
        </div>
      )}
      <div className="mb-4 flex justify-end">
        <a href={`/q/${token}/pdf?download=1`} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900">
          Download PDF
        </a>
      </div>
      <QuotationDocument doc={doc} shareToken={token} />
    </>
  );
}
