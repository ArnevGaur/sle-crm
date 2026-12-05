"use client";

import { useActionState } from "react";
import { Alert, Button, ButtonLink } from "@/components/ui";
import { SOURCE_LABELS, options } from "@/lib/labels";
import type { FormState } from "@/lib/validation";
import { CustomerFields, DuplicateOverride, type CustomerDefaults } from "./customer-fields";

export function CustomerForm({
  action,
  defaults,
  submitLabel,
  cancelHref,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  defaults?: CustomerDefaults;
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-6 rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
      {state.error && <Alert>{state.error}</Alert>}
      <CustomerFields state={state} defaults={defaults} sourceOptions={options(SOURCE_LABELS)} />
      <DuplicateOverride state={state} label={defaults ? "Save anyway" : "Create anyway"} />
      <div className="flex justify-end gap-2 border-t border-stone-100 pt-4">
        <ButtonLink href={cancelHref} variant="secondary">Cancel</ButtonLink>
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : submitLabel}</Button>
      </div>
    </form>
  );
}
