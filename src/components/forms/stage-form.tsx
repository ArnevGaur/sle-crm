"use client";

import { useActionToast } from "@/components/toast";
import { useActionState, useState } from "react";
import type { EnquiryStage } from "@/generated/prisma/enums";
import { changeStageAction } from "@/server/actions/enquiries";
import { STAGES, STAGE_LABELS } from "@/lib/labels";
import { Alert, Button, Field, inputClass } from "@/components/ui";

export function StageForm({ enquiryId, current }: { enquiryId: string; current: EnquiryStage }) {
  const [state, action, pending] = useActionState(changeStageAction, {});
  useActionToast(state, "Stage updated");
  const [stage, setStage] = useState<EnquiryStage>(current);
  const [prevCurrent, setPrevCurrent] = useState(current);
  // Follow the server value after a successful change.
  if (current !== prevCurrent) {
    setPrevCurrent(current);
    setStage(current);
  }

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="enquiryId" value={enquiryId} />
      {state.error && <Alert>{state.error}</Alert>}
      <Field label="Move to stage" name="stage">
        <select id="stage" name="stage" value={stage} onChange={(e) => setStage(e.target.value as EnquiryStage)} className={inputClass}>
          {STAGES.map((s) => (
            <option key={s} value={s}>{STAGE_LABELS[s]}{s === current ? " (current)" : ""}</option>
          ))}
        </select>
      </Field>
      {stage === "LOST" ? (
        <Field label="Reason lost" name="lostReason" required error={state.fieldErrors?.lostReason}>
          <input id="lostReason" name="lostReason" required className={inputClass} placeholder="e.g. Price too high, went with competitor" />
        </Field>
      ) : (
        <Field label="Note" name="note">
          <input id="note" name="note" className={inputClass} placeholder="Optional" />
        </Field>
      )}
      <Button type="submit" loading={pending} disabled={stage === current} className="w-full">
        {pending ? "Updating…" : "Update stage"}
      </Button>
    </form>
  );
}
