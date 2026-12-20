import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { CATEGORY_LABELS, SOURCE_LABELS } from "@/lib/labels";
import { formatDate, formatDbDate, todayDbDate } from "@/lib/time";
import { formatMoneyExact } from "@/lib/money";
import { getCustomerProfile } from "@/server/queries/customers";
import { Badge, ButtonLink, Card, DescriptionList, PageHeader, Skeleton } from "@/components/ui";
import { PriorityBadge, QuotationStatusBadge, StageBadge } from "@/components/badges";
import { Timeline } from "@/components/timeline";
import { InteractionForm } from "@/components/forms/interaction-form";
import { OrderList } from "@/components/order-list";

export default function CustomerPage({ params }: PageProps<"/customers/[id]">) {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <CustomerProfile params={params} />
    </Suspense>
  );
}

async function CustomerProfile({ params }: { params: PageProps<"/customers/[id]">["params"] }) {
  const user = await requireUser("customer:view");
  const { id } = await params;
  const c = await getCustomerProfile(id);
  if (!c) notFound();

  const canEdit = can(user.role, "customer:edit");
  const canSeeEnquiries = can(user.role, "enquiry:view");
  const canSeeReqs = can(user.role, "requirement:view");
  const canSeeQuotes = can(user.role, "quotation:view");
  const openEnquiries = c.enquiries.filter((e) => e.stage !== "CONVERTED" && e.stage !== "LOST");
  const converted = c.enquiries.filter((e) => e.stage === "CONVERTED").length;
  const today = todayDbDate();
  const address = [c.addressLine, c.city, c.state, c.pincode, c.country].filter(Boolean).join(", ");

  return (
    <>
      <PageHeader
        title={c.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs">{c.code}</span>
            <Badge>{CATEGORY_LABELS[c.category]}</Badge>
            <Badge>via {SOURCE_LABELS[c.source]}</Badge>
            {c.businessName && <span>{c.businessName}</span>}
          </span>
        }
        actions={
          <>
            {canEdit && <ButtonLink href={`/customers/${c.id}/edit`} variant="secondary">Edit</ButtonLink>}
            {canSeeEnquiries && canEdit && <ButtonLink href={`/enquiries/new?customerId=${c.id}`}>New enquiry</ButtonLink>}
          </>
        }
      />

      <div className="stagger mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Open enquiries" value={openEnquiries.length} />
        <Stat label="Converted" value={converted} />
        <Stat label="First enquiry" value={formatDate(c.firstEnquiryAt)} />
        <Stat label="Last interaction" value={formatDate(c.lastInteractionAt)} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="stagger space-y-6 lg:col-span-2">
          {canSeeEnquiries && (
            <Card title={`Enquiries (${c.enquiries.length})`}>
              {c.enquiries.length === 0 ? (
                <p className="text-sm text-stone-500">No enquiries yet.</p>
              ) : (
                <ul className="divide-y divide-stone-100">
                  {c.enquiries.map((e) => {
                    const overdue = e.nextFollowUpOn && e.nextFollowUpOn < today && e.stage !== "CONVERTED" && e.stage !== "LOST";
                    return (
                      <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                        <div className="min-w-0">
                          <Link href={`/enquiries/${e.id}`} className="font-medium text-stone-900 hover:text-emerald-800">
                            {e.productInterest}
                          </Link>
                          <p className="text-xs text-stone-500">
                            {e.code} · {formatDate(e.receivedAt)} · {e.assignedTo?.name ?? "Unassigned"}
                            {e.nextFollowUpOn && (
                              <span className={overdue ? "font-medium text-red-600" : ""}> · follow up {formatDbDate(e.nextFollowUpOn)}</span>
                            )}
                          </p>
                        </div>
                        <div className="flex gap-1.5">
                          <PriorityBadge priority={e.priority} />
                          <StageBadge stage={e.stage} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          )}

          {canSeeReqs && c.requirementSheets.length > 0 && (
            <Card title={`Requirement sheets (${c.requirementSheets.length})`}>
              <ul className="divide-y divide-stone-100">
                {c.requirementSheets.map((r) => (
                  <li key={r.id} className="py-2.5 first:pt-0 last:pb-0">
                    <Link href={`/requirements/${r.id}`} className="font-medium text-stone-900 hover:text-emerald-800">
                      {r.items.map((i) => `${i.productName} × ${i.quantity}`).join(", ")}
                      {r._count.items > 3 && ` +${r._count.items - 3} more`}
                    </Link>
                    <p className="text-xs text-stone-500">{r.code} · {formatDate(r.createdAt)}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {canSeeQuotes && c.quotations.length > 0 && (
            <Card title={`Quotations (${c.quotations.length})`}>
              <ul className="divide-y divide-stone-100">
                {c.quotations.map((q) => (
                  <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                    <div>
                      <Link href={`/quotations/${q.id}`} className="font-mono text-xs font-medium text-stone-900 hover:text-emerald-800">{q.code}</Link>
                      <p className="text-xs text-stone-500">{formatDbDate(q.issuedOn)}</p>
                    </div>
                    <span className="flex items-center gap-2">
                      <span className="text-sm font-medium tabular-nums">{formatMoneyExact(q.grandTotal, q.currency)}</span>
                      <QuotationStatusBadge status={q.status} approved={!!q.approvedById} />
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title="Log an interaction">
            <InteractionForm customerId={c.id} enquiries={canSeeEnquiries ? openEnquiries : undefined} />
          </Card>

          <Card title="Interaction history">
            <Timeline items={c.interactions} showEnquiry={canSeeEnquiries} />
          </Card>
        </div>

        <div className="stagger space-y-6">
          <Card title="Details">
            <DescriptionList
              items={[
                { label: "Phone", value: <a href={`tel:${c.phone}`} className="hover:underline">{c.phone}</a> },
                { label: "Alternate phone", value: c.altPhone },
                { label: "Email", value: c.email && <a href={`mailto:${c.email}`} className="hover:underline">{c.email}</a> },
                { label: "GSTIN / TRN", value: c.gstin },
                { label: "Address", value: address },
                {
                  label: "Consent",
                  value: [
                    c.whatsappOptIn && "WhatsApp",
                    c.emailOptIn && !c.emailUnsubscribedAt && "Email",
                    c.emailUnsubscribedAt && `Unsubscribed from email on ${formatDate(c.emailUnsubscribedAt)}`,
                  ]
                    .filter(Boolean)
                    .join(", ") || "None recorded",
                },
                { label: "Added", value: `${formatDate(c.createdAt)}${c.createdBy ? ` by ${c.createdBy.name}` : ""}` },
              ]}
            />
            {c.notes && (
              <div className="mt-4 border-t border-stone-100 pt-4">
                <p className="text-xs font-medium text-stone-500">Notes</p>
                <p className="mt-1 text-sm whitespace-pre-line text-stone-800">{c.notes}</p>
              </div>
            )}
          </Card>

          {can(user.role, "order:view") && (
            <Card title={`Orders (${c.orders.length})`}>
              {c.orders.length === 0 ? (
                <p className="text-sm text-stone-500">No orders yet. Orders are created from accepted quotations.</p>
              ) : (
                <OrderList orders={c.orders} />
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="animate-rise rounded-2xl border border-stone-900/[0.08] bg-white px-4 py-3">
      <p className="text-xs font-medium text-stone-500">{label}</p>
      <p className="mt-1 text-lg font-medium tabular-nums text-stone-900">{value}</p>
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="stagger space-y-6">
      <Skeleton className="h-12 w-72" />
      <div className="grid grid-cols-4 gap-3">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-20" />)}</div>
      <div className="grid grid-cols-3 gap-6">
        <Skeleton className="col-span-2 h-96" />
        <Skeleton className="h-96" />
      </div>
    </div>
  );
}
