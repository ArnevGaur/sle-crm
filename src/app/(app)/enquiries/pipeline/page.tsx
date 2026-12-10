import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { formatDbDate, todayDbDate } from "@/lib/time";
import { activeTeam, pipelineEnquiries } from "@/server/queries/enquiries";
import { ButtonLink, PageHeader, Skeleton, filterClass } from "@/components/ui";
import { str } from "@/components/lists/pagination";
import { PipelineBoard, type BoardCard } from "./board";

export const metadata: Metadata = { title: "Pipeline" };

export default function PipelinePage({ searchParams }: PageProps<"/enquiries/pipeline">) {
  return (
    <>
      <PageHeader
        title="Enquiry pipeline"
        subtitle="Drag a card to move it to another stage. Converted and lost columns show the last 30 days."
        actions={
          <>
            <ButtonLink href="/enquiries/import" variant="secondary">Import from Excel</ButtonLink>
            <ButtonLink href="/enquiries/new">Add lead</ButtonLink>
          </>
        }
      />
      <Suspense fallback={<BoardSkeleton />}>
        <Board searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Board({ searchParams }: { searchParams: PageProps<"/enquiries/pipeline">["searchParams"] }) {
  const user = await requireUser("enquiry:view");
  const assignee = str((await searchParams).assignee);
  const [rows, team] = await Promise.all([pipelineEnquiries(assignee, user.id), activeTeam()]);
  const today = todayDbDate();

  const cards: BoardCard[] = rows.map((e) => {
    const open = e.stage !== "CONVERTED" && e.stage !== "LOST";
    return {
      id: e.id,
      code: e.code,
      title: e.productInterest,
      customer: e.customer.name,
      stage: e.stage,
      priority: e.priority,
      assignee: e.assignedTo?.name ?? null,
      followUp: open && e.nextFollowUpOn ? formatDbDate(e.nextFollowUpOn) : null,
      overdue: !!(open && e.nextFollowUpOn && e.nextFollowUpOn < today),
    };
  });

  return (
    <>
      <form className="mb-4 flex items-center gap-2">
        <label htmlFor="assignee" className="text-sm text-stone-600">Showing</label>
        <select id="assignee" name="assignee" defaultValue={assignee ?? ""} className={filterClass}>
          <option value="">Everyone&apos;s enquiries</option>
          <option value="me">My enquiries</option>
          <option value="none">Unassigned</option>
          {team.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <button className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-stone-50">Apply</button>
        {assignee && <Link href="/enquiries/pipeline" className="px-2 text-sm text-stone-500 hover:text-stone-800">Clear</Link>}
      </form>
      <PipelineBoard cards={cards} canEdit={can(user.role, "enquiry:edit")} />
    </>
  );
}

function BoardSkeleton() {
  return (
    <div className="flex gap-3 overflow-hidden">
      {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[480px] w-64 shrink-0" />)}
    </div>
  );
}
