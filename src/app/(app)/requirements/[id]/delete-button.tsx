"use client";

import { useState, useTransition } from "react";
import { deleteRequirementAction } from "@/server/actions/requirements";
import { Button } from "@/components/ui";

export function DeleteRequirementButton({ sheetId, code }: { sheetId: string; code: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        variant="ghost"
        className="text-red-700 hover:bg-red-50"
        disabled={pending}
        onClick={() => {
          if (!confirm(`Delete requirement sheet ${code} and its files? This can't be undone.`)) return;
          start(async () => {
            const r = await deleteRequirementAction(sheetId);
            if (r?.error) setError(r.error);
          });
        }}
      >
        {pending ? "Deleting…" : "Delete"}
      </Button>
      {error && <span role="alert" className="text-sm text-red-700">{error}</span>}
    </>
  );
}
