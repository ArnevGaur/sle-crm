import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { formatDateTime } from "@/lib/time";
import { Card, PageHeader, Skeleton } from "@/components/ui";
import { undoImportAction } from "@/server/actions/import";
import { Importer } from "./importer";
import { UndoButton } from "./undo-button";

export const metadata: Metadata = { title: "Import leads" };

export default function ImportPage() {
  return (
    <>
      <PageHeader
        title="Import leads from Excel"
        subtitle="Upload an Excel (.xlsx, .xls) or CSV file. Columns are matched automatically; you can check and adjust before anything is saved."
      />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content />
      </Suspense>
    </>
  );
}

async function Content() {
  const user = await requireUser("enquiry:edit");
  const batches = await db.importBatch.findMany({
    orderBy: { createdAt: "desc" },
    take: 10,
    include: { createdBy: { select: { name: true } } },
  });
  const isManager = can(user.role, "lead:manage");

  return (
    <div className="stagger space-y-6">
      <Importer />

      {batches.length > 0 && (
        <Card title="Recent imports">
          <ul className="divide-y divide-stone-100 text-sm">
            {batches.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-stone-900">{b.fileName}</p>
                  <p className="text-xs text-stone-500">
                    {formatDateTime(b.createdAt)} · {b.createdBy?.name ?? "Unknown"} · {b.rowCount} rows: {b.createdEnquiries} imported ({b.createdCustomers} new customers),{" "}
                    {b.skipped} skipped, {b.failed} with errors
                  </p>
                </div>
                {b.undoneAt ? (
                  <span className="text-xs text-stone-500">Undone {formatDateTime(b.undoneAt)}</span>
                ) : (
                  (b.createdById === user.id || isManager) &&
                  b.createdEnquiries > 0 && (
                    <UndoButton action={undoImportAction.bind(null, b.id)} label={`Undo (${b.createdEnquiries} ${b.createdEnquiries === 1 ? "enquiry" : "enquiries"})`} />
                  )
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-stone-500">
            Undo removes the enquiries an import created, and any customers it created that have no other activity. See them
            under <Link href="/enquiries" className="text-emerald-800 hover:underline">Enquiries</Link>.
          </p>
        </Card>
      )}
    </div>
  );
}
