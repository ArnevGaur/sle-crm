import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { CATEGORY_LABELS, SOURCE_LABELS, STAGE_LABELS } from "@/lib/labels";
import { formatDate, formatDateTime, formatDbDate, todayDbDate } from "@/lib/time";
import { getEnquiry } from "@/server/queries/enquiries";
import { ButtonLink, Card, DescriptionList, PageHeader, Skeleton } from "@/components/ui";
import { PriorityBadge, QuotationStatusBadge, StageBadge } from "@/components/badges";
import { formatMoneyExact } from "@/lib/money";
import { Timeline } from "@/components/timeline";
import { StageProgress } from "@/components/stage-progress";
import { StageForm } from "@/components/forms/stage-form";
import { InteractionForm } from "@/components/forms/interaction-form";
import { OrderList } from "@/components/order-list";

export default function EnquiryPage({ params }: PageProps<"/enquiries/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[700px]" />}>
      <EnquiryDetail params={params} />
    </Suspense>
  );
}

async function EnquiryDetail({ params }: { params: PageProps<"/enquiries/[id]">["params"] }) {
  const user = await requireUser("enquiry:view");
  const { id } = await params;
  const e = await getEnquiry(id);
  if (!e) notFound();

  const canEdit = can(user.role, "enquiry:edit");
  const canSeeReqs = can(user.role, "requirement:view");
  const canAddReq = can(user.role, "requirement:edit");
  const canSeeQuotes = can(user.role, "quotation:view");
  const canAddQuote = can(user.role, "quotation:edit");
  const open = e.stage !== "CONVERTED" && e.stage !== "LOST";
  const overdue = open && e.nextFollowUpOn && e.nextFollowUpOn < todayDbDate();
  const c = e.customer;

  return (
    <>
      <PageHeader
        title={e.productInterest}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs">{e.code}</span>
            <StageBadge stage={e.stage} />
            <PriorityBadge priority={e.priority} />
            <span>for <Link href={`/customers/${c.id}`} className="font-medium text-stone-800 hover:text-emerald-800">{c.name}</Link></span>
          </span>
        }
        actions={canEdit && <ButtonLink href={`/enquiries/${e.id}/edit`} variant="secondary">Edit</ButtonLink>}
      />

      <div className="mb-6 rounded-2xl border border-stone-900/[0.08] bg-white px-5 py-4">
        <StageProgress stage={e.stage} />
        {e.stage === "LOST" && e.lostReason && <p className="mt-3 text-sm text-stone-600">Lost: {e.lostReason}</p>}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="stagger space-y-6 lg:col-span-2">
          <Card title="Enquiry details">
            <DescriptionList
              items={[
                { label: "Source", value: SOURCE_LABELS[e.source] },
                { label: "Received", value: formatDateTime(e.receivedAt) },
                { label: "Product category", value: e.productCategory },
                { label: "Assigned to", value: e.assignedTo?.name ?? "Unassigned" },
                {
                  label: "Next follow-up",
                  value: open ? (
                    <span className={overdue ? "font-medium text-red-600" : ""}>
                      {formatDbDate(e.nextFollowUpOn)}{overdue ? " (overdue)" : ""}
                    </span>
                  ) : "—",
                },
                { label: "Created", value: `${formatDate(e.createdAt)}${e.createdBy ? ` by ${e.createdBy.name}` : ""}` },
              ]}
            />
            {e.description && (
              <div className="mt-4 border-t border-stone-100 pt-4">
                <p className="text-xs font-medium text-stone-500">Details</p>
                <p className="mt-1 text-sm whitespace-pre-line text-stone-800">{e.description}</p>
              </div>
            )}
          </Card>

          {canSeeReqs && (
            <Card
              title={`Requirement sheets (${e.requirementSheets.length})`}
              actions={canAddReq && <ButtonLink href={`/requirements/new?enquiryId=${e.id}`} variant="secondary" size="sm">Add requirement sheet</ButtonLink>}
            >
              {e.requirementSheets.length === 0 ? (
                <p className="text-sm text-stone-500">No requirement sheet yet. Add one once the customer tells you what they need: products, quantities, specs and photos.</p>
              ) : (
                <ul className="divide-y divide-stone-100">
                  {e.requirementSheets.map((r) => (
                    <li key={r.id} className="py-2.5 first:pt-0 last:pb-0">
                      <Link href={`/requirements/${r.id}`} className="font-medium text-stone-900 hover:text-emerald-800">
                        {r.items.map((i) => `${i.productName} × ${i.quantity}`).join(", ")}
                        {r._count.items > 3 && ` +${r._count.items - 3} more`}
                      </Link>
                      <p className="text-xs text-stone-500">
                        {r.code} · {formatDate(r.createdAt)} · {r._count.attachments} file{r._count.attachments === 1 ? "" : "s"}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {canSeeQuotes && (
            <Card
              title={`Quotations (${e.quotations.length})`}
              actions={canAddQuote && <ButtonLink href={`/quotations/new?${e.requirementSheets[0] ? `requirementId=${e.requirementSheets[0].id}` : `enquiryId=${e.id}`}`} variant="secondary" size="sm">Create quotation</ButtonLink>}
            >
              {e.quotations.length === 0 ? (
                <p className="text-sm text-stone-500">No quotations yet.{e.requirementSheets[0] ? ` “Create quotation” starts from ${e.requirementSheets[0].code}.` : ""}</p>
              ) : (
                <ul className="divide-y divide-stone-100">
                  {e.quotations.map((q) => (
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
              )}
            </Card>
          )}

          {e.orders.length > 0 && can(user.role, "order:view") && (
            <Card title={`Orders (${e.orders.length})`}>
              <OrderList orders={e.orders} />
            </Card>
          )}

          <Card title="Log an interaction">
            <InteractionForm customerId={c.id} enquiryId={e.id} />
          </Card>

          <Card title="Activity">
            <Timeline items={e.interactions} />
          </Card>
        </div>

        <div className="stagger space-y-6">
          {canEdit && (
            <Card title="Pipeline stage">
              <StageForm enquiryId={e.id} current={e.stage} />
            </Card>
          )}

          <Card title="Customer" actions={<Link href={`/customers/${c.id}`} className="text-xs font-medium text-emerald-800 hover:underline">Open profile</Link>}>
            <DescriptionList
              items={[
                { label: "Name", value: c.name },
                { label: "Customer ID", value: c.code },
                { label: "Phone", value: <a href={`tel:${c.phone}`} className="hover:underline">{c.phone}</a> },
                { label: "Email", value: c.email },
                { label: "Category", value: CATEGORY_LABELS[c.category] },
                { label: "Business", value: c.businessName },
              ]}
            />
          </Card>

          <Card title="Stage history">
            <ol className="space-y-3">
              {e.stageChanges.map((s) => (
                <li key={s.id} className="text-sm">
                  <p className="text-stone-900">
                    {s.fromStage ? <>{STAGE_LABELS[s.fromStage]} → </> : "Created as "}
                    <span className="font-medium">{STAGE_LABELS[s.toStage]}</span>
                  </p>
                  {s.note && <p className="text-stone-600">{s.note}</p>}
                  <p className="text-xs text-stone-500">{formatDateTime(s.changedAt)}{s.changedBy ? ` · ${s.changedBy.name}` : ""}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
