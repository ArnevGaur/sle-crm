import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { dbDateToKey, toDateTimeLocalValue } from "@/lib/time";
import { updateEnquiryAction } from "@/server/actions/enquiries";
import { activeTeam, getEnquiry } from "@/server/queries/enquiries";
import { EnquiryForm } from "@/components/forms/enquiry-form";
import { PageHeader, Skeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Edit enquiry" };

export default function EditEnquiryPage({ params }: PageProps<"/enquiries/[id]/edit">) {
  return (
    <div className="max-w-3xl">
      <Suspense fallback={<Skeleton className="h-[600px]" />}>
        <EditEnquiry params={params} />
      </Suspense>
    </div>
  );
}

async function EditEnquiry({ params }: { params: PageProps<"/enquiries/[id]/edit">["params"] }) {
  await requireUser("enquiry:edit");
  const { id } = await params;
  const [e, team] = await Promise.all([getEnquiry(id), activeTeam()]);
  if (!e) notFound();
  // Keep a now-inactive assignee selectable so saving doesn't silently unassign.
  const options = e.assignedTo && !team.some((t) => t.id === e.assignedTo!.id) ? [...team, e.assignedTo] : team;
  return (
    <>
      <PageHeader title={`Edit ${e.code}`} subtitle="Use the stage panel on the enquiry page to move it through the pipeline." />
      <EnquiryForm
        action={updateEnquiryAction.bind(null, e.id)}
        team={options}
        customer={e.customer}
        submitLabel="Save changes"
        cancelHref={`/enquiries/${e.id}`}
        defaults={{
          source: e.source,
          receivedAt: toDateTimeLocalValue(e.receivedAt),
          productInterest: e.productInterest,
          productCategory: e.productCategory,
          description: e.description,
          priority: e.priority,
          assignedToId: e.assignedToId,
          nextFollowUpOn: e.nextFollowUpOn ? dbDateToKey(e.nextFollowUpOn) : null,
        }}
      />
    </>
  );
}
