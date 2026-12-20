import type { EnquiryStage } from "@/generated/prisma/enums";
import { OPEN_STAGES, STAGE_LABELS } from "@/lib/labels";
import { cx } from "@/components/ui";

/** Horizontal stepper across the pipeline; closed stages shown as the final step. */
export function StageProgress({ stage }: { stage: EnquiryStage }) {
  const steps: EnquiryStage[] = [...OPEN_STAGES, stage === "LOST" ? "LOST" : "CONVERTED"];
  const idx = stage === "LOST" ? steps.length - 1 : steps.indexOf(stage);
  return (
    <ol className="flex gap-1" aria-label="Pipeline progress">
      {steps.map((s, i) => {
        const done = i < idx;
        const current = i === idx;
        return (
          <li key={s} className="min-w-0 flex-1" aria-current={current ? "step" : undefined}>
            <div className="h-1.5 overflow-hidden rounded-full bg-stone-200">
              {(done || current) && (
                <div
                  className={cx("h-1.5 origin-left animate-grow-x rounded-full", current && stage === "LOST" ? "bg-stone-400" : "bg-emerald-700")}
                  style={{ ["--delay" as string]: `${i * 70}ms` }}
                />
              )}
            </div>
            <p className={cx("mt-1.5 hidden truncate text-[11px] sm:block", current ? "font-medium text-stone-900" : "text-stone-500")}>
              {STAGE_LABELS[s]}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
