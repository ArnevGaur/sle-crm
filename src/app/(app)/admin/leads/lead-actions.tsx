"use client";

import { useActionState } from "react";
import type { LeadActionState } from "@/server/actions/leads";
import { Alert, Button, filterClass } from "@/components/ui";

/** A button that runs a server action and shows its result underneath. */
export function ActionButton({
  action,
  label,
  pendingLabel,
  variant = "secondary",
  compact,
}: {
  action: () => Promise<LeadActionState>;
  label: string;
  pendingLabel: string;
  variant?: "primary" | "secondary" | "ghost";
  compact?: boolean;
}) {
  const [state, run, pending] = useActionState<LeadActionState>(() => action(), {});
  return (
    <form action={run} className={compact ? "inline" : "space-y-2"}>
      <Button type="submit" variant={variant} disabled={pending} className={compact ? "px-2 py-1 text-xs" : undefined}>
        {pending ? pendingLabel : label}
      </Button>
      {!compact && state.ok && <Alert tone="success">{state.ok}</Alert>}
      {state.error && (compact ? <span className="ml-2 text-xs text-red-700">{state.error}</span> : <Alert>{state.error}</Alert>)}
    </form>
  );
}

export function ImportForm({ action }: { action: (prev: LeadActionState, form: FormData) => Promise<LeadActionState> }) {
  const [state, run, pending] = useActionState(action, {});
  return (
    <form action={run} className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="import-days" className="text-sm text-stone-700">Import leads from the last</label>
        <select id="import-days" name="days" defaultValue="7" className={filterClass}>
          <option value="1">1 day</option>
          <option value="7">7 days</option>
          <option value="30">30 days</option>
          <option value="90">90 days</option>
        </select>
        <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Importing…" : "Import"}</Button>
      </div>
      {state.ok && <Alert tone="success">{state.ok}</Alert>}
      {state.error && <Alert>{state.error}</Alert>}
    </form>
  );
}
