import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { formatDate, formatDbDate } from "@/lib/time";
import { formatMoney, formatMoneyExact } from "@/lib/money";
import { currencyForCustomer } from "@/lib/currency";
import { storageReady } from "@/lib/storage";
import { getRequirement } from "@/server/queries/requirements";
import { ButtonLink, Card, DescriptionList, PageHeader, Skeleton } from "@/components/ui";
import { QuotationStatusBadge, StageBadge } from "@/components/badges";
import { Attachments } from "./attachments";
import { DeleteRequirementButton } from "./delete-button";

export default function RequirementPage({ params }: PageProps<"/requirements/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[700px]" />}>
      <RequirementDetail params={params} />
    </Suspense>
  );
}

async function RequirementDetail({ params }: { params: PageProps<"/requirements/[id]">["params"] }) {
  const user = await requireUser("requirement:view");
  const { id } = await params;
  const r = await getRequirement(id);
  if (!r) notFound();

  const canEdit = can(user.role, "requirement:edit");
  const canSeeQuotes = can(user.role, "quotation:view");
  const canQuote = can(user.role, "quotation:edit");
  const totalQty = r.items.reduce((n, i) => n + i.quantity, 0);

  return (
    <>
      <PageHeader
        title={`Requirement sheet ${r.code}`}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span>for <Link href={`/customers/${r.customer.id}`} className="font-medium text-stone-800 hover:text-emerald-800">{r.customer.name}</Link></span>
            {r.enquiry && (
              <>
                <span>·</span>
                <Link href={`/enquiries/${r.enquiry.id}`} className="hover:text-emerald-800">{r.enquiry.code}</Link>
                <StageBadge stage={r.enquiry.stage} />
              </>
            )}
          </span>
        }
        actions={
          canEdit && (
            <>
              {r.quotations.length === 0 && <DeleteRequirementButton sheetId={r.id} code={r.code} />}
              <ButtonLink href={`/requirements/${r.id}/edit`} variant="secondary">Edit</ButtonLink>
            </>
          )
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="stagger space-y-6 lg:col-span-2">
          <Card title={`Products (${r.items.length} · ${totalQty} units)`}>
            <div className="-mx-5 -my-5 overflow-x-auto">
              <table className="min-w-full divide-y divide-stone-100 text-sm">
                <thead className="bg-stone-50 text-left text-xs font-medium text-stone-500">
                  <tr>
                    <th className="px-5 py-2.5">#</th>
                    <th className="px-5 py-2.5">Product</th>
                    <th className="px-5 py-2.5 text-right">Qty</th>
                    <th className="px-5 py-2.5">Specifications</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {r.items.map((i, n) => (
                    <tr key={i.id} className="align-top">
                      <td className="px-5 py-3 text-stone-500">{n + 1}</td>
                      <td className="px-5 py-3">
                        <p className="font-medium text-stone-900">{i.productName}</p>
                        <p className="text-xs text-stone-500">
                          {[i.productCategory, i.product?.sku && `SKU ${i.product.sku}`].filter(Boolean).join(" · ") || "Custom item"}
                        </p>
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums">{i.quantity}</td>
                      <td className="px-5 py-3 whitespace-pre-line text-stone-700">{i.specifications || <span className="text-stone-400">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title="Order details">
            <DescriptionList
              items={[
                { label: "Delivery location", value: r.deliveryLocation },
                { label: "Expected delivery by", value: r.expectedDeliveryOn && formatDbDate(r.expectedDeliveryOn) },
                { label: "Budget", value: r.budget !== null && formatMoney(r.budget, currencyForCustomer(r.customer)) },
                { label: "Created", value: `${formatDate(r.createdAt)}${r.createdBy ? ` by ${r.createdBy.name}` : ""}` },
              ]}
            />
            {r.customization && (
              <div className="mt-4 border-t border-stone-100 pt-4">
                <p className="text-xs font-medium text-stone-500">Customisation</p>
                <p className="mt-1 text-sm whitespace-pre-line text-stone-800">{r.customization}</p>
              </div>
            )}
            {r.remarks && (
              <div className="mt-4 border-t border-stone-100 pt-4">
                <p className="text-xs font-medium text-stone-500">Remarks</p>
                <p className="mt-1 text-sm whitespace-pre-line text-stone-800">{r.remarks}</p>
              </div>
            )}
          </Card>

          <Card title={`Photos & files (${r.attachments.length})`}>
            <Attachments sheetId={r.id} attachments={r.attachments} canEdit={canEdit} storageReady={storageReady()} />
          </Card>
        </div>

        <div className="stagger space-y-6">
          <Card title="Customer" actions={<Link href={`/customers/${r.customer.id}`} className="text-xs font-medium text-emerald-800 hover:underline">Open profile</Link>}>
            <DescriptionList
              items={[
                { label: "Name", value: r.customer.name },
                { label: "Customer ID", value: r.customer.code },
                { label: "Phone", value: <a href={`tel:${r.customer.phone}`} className="hover:underline">{r.customer.phone}</a> },
                { label: "Email", value: r.customer.email },
                { label: "Business", value: r.customer.businessName },
              ]}
            />
          </Card>

          {canSeeQuotes && (
            <Card
              title="Quotations"
              actions={canQuote && <ButtonLink href={`/quotations/new?requirementId=${r.id}`} variant="secondary" size="sm">Create quotation</ButtonLink>}
            >
              {r.quotations.length === 0 ? (
                <p className="text-sm text-stone-500">No quotations yet. “Create quotation” copies these products, with catalogue prices where the product is linked.</p>
              ) : (
                <ul className="divide-y divide-stone-100 text-sm">
                  {r.quotations.map((q) => (
                    <li key={q.id} className="flex items-center justify-between gap-2 py-2">
                      <Link href={`/quotations/${q.id}`} className="font-mono text-xs hover:text-emerald-800">{q.code}</Link>
                      <span className="flex items-center gap-2">
                        <span className="tabular-nums">{formatMoneyExact(q.grandTotal, q.currency)}</span>
                        <QuotationStatusBadge status={q.status} approved={!!q.approvedById} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
