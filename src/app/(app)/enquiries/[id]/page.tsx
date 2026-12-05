import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { CATEGORY_LABELS, SOURCE_LABELS, STAGE_LABELS } from "@/lib/labels";
import { formatDate, formatDateTime, formatDbDate, todayDbDate } from "@/lib/time";
import { getEnquiry } from "@/server/queries/enquiries";
import { ButtonLink, Card, DescriptionList, PageHeader, Skeleton } from "@/components/ui";
import { PriorityBadge, StageBadge } from "@/components/badges";
import { Timeline } from "@/components/timeline";
import { StageProgress } from "@/components/stage-progress";
import { StageForm } from "@/components/forms/stage-form";
import { InteractionForm } from "@/components/forms/interaction-form";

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

      <div className="mb-6 rounded-xl border border-stone-200 bg-white px-5 py-4 shadow-sm">
        <StageProgress stage={e.stage} />
        {e.stage === "LOST" && e.lostReason && <p className="mt-3 text-sm text-stone-600">Lost: {e.lostReason}</p>}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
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
                <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Details</p>
                <p className="mt-1 text-sm whitespace-pre-line text-stone-800">{e.description}</p>
              </div>
            )}
          </Card>

          <Card title="Log an interaction">
            <InteractionForm customerId={c.id} enquiryId={e.id} />
          </Card>

          <Card title="Activity">
            <Timeline items={e.interactions} />
          </Card>
        </div>

        <div className="space-y-6">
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
