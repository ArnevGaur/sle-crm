"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteAttachmentAction } from "@/server/actions/requirements";
import { Alert } from "@/components/ui";
import { ACCEPT_FILES, formatBytes, uploadToSheet } from "@/components/forms/upload";

type Att = { id: string; fileName: string; mimeType: string; sizeBytes: number };

const PREVIEWABLE = /^image\/(jpeg|png|webp|gif)$/;

export function Attachments({ sheetId, attachments, canEdit, storageReady }: { sheetId: string; attachments: Att[]; canEdit: boolean; storageReady: boolean }) {
  const router = useRouter();
  const [progress, setProgress] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [removing, startRemove] = useTransition();
  const [viewing, setViewing] = useState<Att | null>(null);

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    const files = Array.from(list);
    const failed: string[] = [];
    for (let i = 0; i < files.length; i++) {
      setProgress(`Uploading ${i + 1} of ${files.length}…`);
      const r = await uploadToSheet(sheetId, files[i]);
      if (!r.ok) failed.push(`${files[i].name}: ${r.error}`);
    }
    setProgress(null);
    setErrors(failed);
    router.refresh();
  }

  function remove(a: Att) {
    if (!confirm(`Delete ${a.fileName}?`)) return;
    startRemove(async () => {
      const r = await deleteAttachmentAction(a.id);
      if (r.error) setErrors([r.error]);
    });
  }

  return (
    <div className="space-y-4">
      {errors.length > 0 && (
        <Alert>
          Some files couldn&apos;t be uploaded:
          <ul className="mt-1 list-disc pl-5">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </Alert>
      )}
      {attachments.length === 0 ? (
        <p className="text-sm text-stone-500">No photos or files yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {attachments.map((a) => (
            <li key={a.id} className="group relative overflow-hidden rounded-lg border border-stone-200 bg-stone-50">
              {PREVIEWABLE.test(a.mimeType) ? (
                <button type="button" onClick={() => setViewing(a)} className="block w-full" aria-label={`View ${a.fileName}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- private file behind auth, not optimisable */}
                  <img src={`/api/files/${a.id}`} alt={a.fileName} loading="lazy" className="h-32 w-full object-cover" />
                </button>
              ) : (
                <a href={`/api/files/${a.id}`} target="_blank" rel="noopener" className="flex h-32 items-center justify-center text-sm font-medium text-stone-400 hover:text-emerald-800">
                  {a.fileName.split(".").pop()}
                </a>
              )}
              <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-xs">
                <a href={`/api/files/${a.id}?download=1`} className="min-w-0 truncate text-stone-800 hover:text-emerald-800" title={`Download ${a.fileName}`}>
                  {a.fileName}
                </a>
                <span className="shrink-0 text-stone-500">{formatBytes(a.sizeBytes)}</span>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => remove(a)}
                  disabled={removing}
                  aria-label={`Delete ${a.fileName}`}
                  className="absolute top-1 right-1 rounded-full bg-white/90 px-2 py-0.5 text-xs font-medium text-stone-700 opacity-0 shadow group-hover:opacity-100 focus:opacity-100 hover:text-red-700"
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && storageReady && (
        <div className="flex items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50">
            <input type="file" multiple accept={ACCEPT_FILES} className="sr-only" disabled={!!progress} onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
            + Add photos or files
          </label>
          {progress && <span className="text-sm text-stone-600" role="status">{progress}</span>}
        </div>
      )}
      {canEdit && !storageReady && <p className="text-xs text-amber-700">File storage isn&apos;t connected yet, so photos can&apos;t be uploaded.</p>}

      {viewing && (
        <div role="dialog" aria-modal="true" aria-label={viewing.fileName} className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setViewing(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- private file behind auth */}
          <img src={`/api/files/${viewing.id}`} alt={viewing.fileName} className="max-h-full max-w-full rounded-lg" />
          <button type="button" onClick={() => setViewing(null)} className="absolute top-4 right-4 rounded-full bg-white px-3 py-1 text-sm font-medium">Close</button>
        </div>
      )}
    </div>
  );
}
