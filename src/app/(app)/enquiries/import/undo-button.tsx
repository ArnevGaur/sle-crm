"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui";

export function UndoButton({ action, label }: { action: () => Promise<{ ok?: string; error?: string }>; label: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok?: string; error?: string }>({});
  if (result.ok) return <p className="max-w-sm text-right text-xs text-emerald-800">Undone. {result.ok}</p>;
  return (
    <div className="text-right">
      <Button
        type="button"
        variant="secondary"
        className="px-2.5 py-1 text-xs"
        disabled={pending}
        onClick={() => {
          if (!confirm("Undo this import? Its enquiries (and customers it created) will be deleted.")) return;
          start(async () => setResult(await action()));
        }}
      >
        {pending ? "Undoing…" : label}
      </Button>
      {result.error && <p className="mt-1 max-w-sm text-xs text-red-700">{result.error}</p>}
    </div>
  );
}
