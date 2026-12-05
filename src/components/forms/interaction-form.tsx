"use client";

import { useActionState, useEffect, useRef } from "react";
import { logInteractionAction } from "@/server/actions/customers";
import { INTERACTION_LABELS } from "@/lib/labels";
import { Alert, Button, Field, inputClass } from "@/components/ui";

const TYPES = (Object.keys(INTERACTION_LABELS) as (keyof typeof INTERACTION_LABELS)[]).filter((t) => t !== "SYSTEM");

export function InteractionForm({
  customerId,
  enquiryId,
  enquiries,
}: {
  customerId: string;
  enquiryId?: string;
  enquiries?: { id: string; code: string; productInterest: string }[];
}) {
  const [state, action, pending] = useActionState(logInteractionAction, {});
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="space-y-3">
      <input type="hidden" name="customerId" value={customerId} />
      {enquiryId && <input type="hidden" name="enquiryId" value={enquiryId} />}
      {state.error && <Alert>{state.error}</Alert>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Type" name="type" error={state.fieldErrors?.type}>
          <select id="type" name="type" defaultValue={state.ok ? "CALL" : (state.values?.type ?? "CALL")} className={inputClass}>
            {TYPES.map((t) => <option key={t} value={t}>{INTERACTION_LABELS[t]}</option>)}
          </select>
        </Field>
        <Field label="When" name="occurredAt" hint="Leave blank for now" error={state.fieldErrors?.occurredAt}>
          <input id="occurredAt" name="occurredAt" type="datetime-local" defaultValue={state.ok ? "" : state.values?.occurredAt} className={inputClass} />
        </Field>
        {!enquiryId && enquiries && enquiries.length > 0 && (
          <Field label="Related enquiry" name="enquiryId">
            <select id="enquiryId" name="enquiryId" defaultValue={state.ok ? "" : (state.values?.enquiryId ?? "")} className={inputClass}>
              <option value="">None</option>
              {enquiries.map((e) => <option key={e.id} value={e.id}>{e.code} · {e.productInterest.slice(0, 30)}</option>)}
            </select>
          </Field>
        )}
      </div>
      <Field label="Summary" name="summary" error={state.fieldErrors?.summary}>
        <textarea id="summary" name="summary" rows={2} required placeholder="What was discussed, what's next…" defaultValue={state.ok ? "" : state.values?.summary} className={inputClass} />
      </Field>
      <div className="flex items-center justify-end gap-3">
        {state.ok && <span role="status" className="text-sm text-emerald-700">{state.message}</span>}
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Log interaction"}</Button>
      </div>
    </form>
  );
}
