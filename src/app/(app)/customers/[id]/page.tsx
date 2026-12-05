import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { CATEGORY_LABELS, SOURCE_LABELS } from "@/lib/labels";
import { APP_CURRENCY, formatDate, formatDbDate, todayDbDate } from "@/lib/time";
import { getCustomerProfile } from "@/server/queries/customers";
import { Badge, ButtonLink, Card, DescriptionList, PageHeader, Skeleton } from "@/components/ui";
import { PriorityBadge, StageBadge } from "@/components/badges";
import { Timeline } from "@/components/timeline";
import { InteractionForm } from "@/components/forms/interaction-form";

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
  const openEnquiries = c.enquiries.filter((e) => e.stage !== "CONVERTED" && e.stage !== "LOST");
  const converted = c.enquiries.filter((e) => e.stage === "CONVERTED").length;
  const today = todayDbDate();
  const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: APP_CURRENCY, maximumFractionDigits: 0 });
  const address = [c.addressLine, c.city, c.state, c.pincode, c.country].filter(Boolean).join(", ");

  return (
    <>
      <PageHeader
        title={c.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs">{c.code}</span>
            <Badge className="bg-stone-100 text-stone-700 ring-stone-200">{CATEGORY_LABELS[c.category]}</Badge>
            <Badge className="bg-stone-100 text-stone-700 ring-stone-200">via {SOURCE_LABELS[c.source]}</Badge>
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

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Open enquiries" value={openEnquiries.length} />
        <Stat label="Converted" value={converted} />
        <Stat label="First enquiry" value={formatDate(c.firstEnquiryAt)} />
        <Stat label="Last interaction" value={formatDate(c.lastInteractionAt)} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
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

          <Card title="Log an interaction">
            <InteractionForm customerId={c.id} enquiries={canSeeEnquiries ? openEnquiries : undefined} />
          </Card>

          <Card title="Interaction history">
            <Timeline items={c.interactions} showEnquiry={canSeeEnquiries} />
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Details">
            <DescriptionList
              items={[
                { label: "Phone", value: <a href={`tel:${c.phone}`} className="hover:underline">{c.phone}</a> },
                { label: "Alternate phone", value: c.altPhone },
                { label: "Email", value: c.email && <a href={`mailto:${c.email}`} className="hover:underline">{c.email}</a> },
                { label: "GSTIN", value: c.gstin },
                { label: "Address", value: address },
                { label: "Consent", value: [c.whatsappOptIn && "WhatsApp", c.emailOptIn && "Email"].filter(Boolean).join(", ") || "None recorded" },
                { label: "Added", value: `${formatDate(c.createdAt)}${c.createdBy ? ` by ${c.createdBy.name}` : ""}` },
              ]}
            />
            {c.notes && (
              <div className="mt-4 border-t border-stone-100 pt-4">
                <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Notes</p>
                <p className="mt-1 text-sm whitespace-pre-line text-stone-800">{c.notes}</p>
              </div>
            )}
          </Card>

          <Card title="Purchase history">
            {c.orders.length === 0 ? (
              <p className="text-sm text-stone-500">No orders yet. Orders will appear here once they are created from accepted quotations.</p>
            ) : (
              <ul className="divide-y divide-stone-100 text-sm">
                {c.orders.map((o) => (
                  <li key={o.id} className="flex justify-between py-2">
                    <span>{o.code} · {formatDbDate(o.orderedOn)}</span>
                    <span className="tabular-nums">{money.format(Number(o.orderValue))}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white px-4 py-3 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-stone-900">{value}</p>
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-12 w-72" />
      <div className="grid grid-cols-4 gap-3">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-20" />)}</div>
      <div className="grid grid-cols-3 gap-6">
        <Skeleton className="col-span-2 h-96" />
        <Skeleton className="h-96" />
      </div>
    </div>
  );
}
