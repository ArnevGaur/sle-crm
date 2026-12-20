import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { formatDate, formatDateTime } from "@/lib/time";
import { formatMoneyExact } from "@/lib/money";
import { buildQuoteDoc } from "@/lib/quote-doc";
import { getQuotation, quotationVersions } from "@/server/queries/quotations";
import { getCompanySettings } from "@/server/settings";
import { ButtonLink, Card, DescriptionList, PageHeader, Skeleton } from "@/components/ui";
import { QuotationStatusBadge, StageBadge } from "@/components/badges";
import { QuotationDocument } from "@/components/quotation-document";
import { QuotationActions, ShareQuotation } from "./actions";

export default function QuotationPage({ params }: PageProps<"/quotations/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[900px]" />}>
      <QuotationDetail params={params} />
    </Suspense>
  );
}

async function QuotationDetail({ params }: { params: PageProps<"/quotations/[id]">["params"] }) {
  const user = await requireUser("quotation:view");
  const q = await getQuotation((await params).id);
  if (!q) notFound();
  const [settings, versions, h] = await Promise.all([getCompanySettings(), quotationVersions(q.code), headers()]);
  const doc = buildQuoteDoc(q, settings);
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const shareUrl = q.shareToken ? `${origin}/q/${q.shareToken}` : null;
  const approved = !!q.approvedById;
  const canEdit = can(user.role, "quotation:edit");

  return (
    <>
      <PageHeader
        title={`Quotation ${q.code}`}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <QuotationStatusBadge status={q.status} approved={approved} />
            <span>for <Link href={`/customers/${q.customer.id}`} className="font-medium text-stone-800 hover:text-emerald-800">{q.customer.name}</Link></span>
            <span>·</span>
            <span className="font-medium text-stone-800 tabular-nums">{formatMoneyExact(q.grandTotal, q.currency)}</span>
          </span>
        }
        actions={
          <>
            <ButtonLink href={`/api/quotations/${q.id}/pdf`} target="_blank" variant="secondary" prefetch={false}>Preview PDF</ButtonLink>
            <ButtonLink href={`/api/quotations/${q.id}/pdf?download=1`} variant="secondary" prefetch={false}>Download PDF</ButtonLink>
          </>
        }
      />

      {q.status === "REVISED" && q.nextVersion && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Replaced by <Link href={`/quotations/${q.nextVersion.id}`} className="font-medium underline">{q.nextVersion.code}</Link>.
        </div>
      )}
      {q.status !== "REVISED" && q.nextVersion && (
        <div className="mb-4 rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-800">
          A revision is being prepared: <Link href={`/quotations/${q.nextVersion.id}`} className="font-medium underline">{q.nextVersion.code}</Link>. This version stays current until the revision is sent.
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <QuotationDocument doc={doc} />
        </div>

        <div className="stagger space-y-6">
          <Card title="Actions">
            <QuotationActions
              id={q.id}
              code={q.code}
              status={q.status}
              approved={approved}
              canEdit={canEdit}
              canApprove={can(user.role, "quotation:approve")}
              hasOrder={!!q.order}
              hasNextVersion={!!q.nextVersion}
              neverSent={!q.sentAt}
            />
            {!q.order && q.status === "ACCEPTED" && can(user.role, "order:edit") && (
              <ButtonLink href={`/orders/new?quotationId=${q.id}`} className="mt-3 w-full">Create order</ButtonLink>
            )}
            {q.order && (
              <p className="mt-3 text-sm">Order <Link href={`/orders/${q.order.id}`} className="font-medium text-emerald-800 hover:underline">{q.order.code}</Link> created from this quotation.</p>
            )}
          </Card>

          {shareUrl && q.status !== "REVISED" && (
            <Card title="Share with customer">
              <ShareQuotation url={shareUrl} code={q.code} customerName={q.customer.name} phone={q.customer.phone} email={q.customer.email} total={formatMoneyExact(q.grandTotal, q.currency)} />
            </Card>
          )}

          <Card title="Details">
            <DescriptionList
              items={[
                { label: "Enquiry", value: q.enquiry && <span className="flex flex-wrap items-center gap-1.5"><Link href={`/enquiries/${q.enquiry.id}`} className="hover:text-emerald-800">{q.enquiry.code}</Link><StageBadge stage={q.enquiry.stage} /></span> },
                { label: "Requirement sheet", value: q.requirementSheet && <Link href={`/requirements/${q.requirementSheet.id}`} className="hover:text-emerald-800">{q.requirementSheet.code}</Link> },
                { label: "Prepared by", value: q.createdBy?.name },
                { label: "Approved by", value: q.approvedBy?.name },
                { label: "Sent", value: q.sentAt && formatDateTime(q.sentAt) },
                { label: "Viewed by customer", value: q.viewedAt && formatDateTime(q.viewedAt) },
                { label: "Customer responded", value: q.respondedAt && formatDateTime(q.respondedAt) },
                { label: "Created", value: formatDate(q.createdAt) },
              ]}
            />
          </Card>

          {versions.length > 1 && (
            <Card title="Versions">
              <ol className="space-y-2 text-sm">
                {versions.map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-2">
                    {v.id === q.id ? <span className="font-mono text-xs font-medium">{v.code}</span> : <Link href={`/quotations/${v.id}`} className="font-mono text-xs hover:text-emerald-800">{v.code}</Link>}
                    <span className="flex items-center gap-2">
                      <span className="tabular-nums text-stone-600">{formatMoneyExact(v.grandTotal, v.currency)}</span>
                      <QuotationStatusBadge status={v.status} approved={!!v.approvedById} />
                    </span>
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
