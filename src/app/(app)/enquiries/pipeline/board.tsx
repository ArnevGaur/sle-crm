"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import type { EnquiryStage, Priority } from "@/generated/prisma/enums";
import { moveEnquiryAction } from "@/server/actions/enquiries";
import { STAGES, STAGE_LABELS } from "@/lib/labels";
import { Alert, cx } from "@/components/ui";
import { PriorityBadge } from "@/components/badges";
import { toast } from "@/components/toast";

export type BoardCard = {
  id: string;
  code: string;
  title: string;
  customer: string;
  stage: EnquiryStage;
  priority: Priority;
  assignee: string | null;
  followUp: string | null;
  overdue: boolean;
};

export function PipelineBoard({ cards, canEdit }: { cards: BoardCard[]; canEdit: boolean }) {
  const [optimistic, applyMove] = useOptimistic(cards, (state, move: { id: string; stage: EnquiryStage }) =>
    state.map((c) => (c.id === move.id ? { ...c, stage: move.stage } : c)),
  );
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<EnquiryStage | null>(null);
  const [, startTransition] = useTransition();

  function move(id: string, stage: EnquiryStage) {
    const card = optimistic.find((c) => c.id === id);
    if (!card || card.stage === stage) return;
    let reason: string | undefined;
    if (stage === "LOST") {
      reason = window.prompt(`Why was ${card.code} lost?`)?.trim();
      if (!reason) return;
    }
    setError(null);
    startTransition(async () => {
      applyMove({ id, stage });
      const res = await moveEnquiryAction(id, stage, reason);
      if (res.error) setError(res.error);
      else toast(`${card.code} moved to ${STAGE_LABELS[stage].toLowerCase()}`);
    });
  }

  return (
    <>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8">
        {STAGES.map((stage) => {
          const column = optimistic.filter((c) => c.stage === stage);
          return (
            <section
              key={stage}
              aria-label={STAGE_LABELS[stage]}
              onDragOver={(e) => {
                if (!canEdit) return;
                e.preventDefault();
                setDragOver(stage);
              }}
              onDragLeave={() => setDragOver((s) => (s === stage ? null : s))}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(null);
                const id = e.dataTransfer.getData("text/plain");
                if (id) move(id, stage);
              }}
              className={cx(
                "flex w-64 shrink-0 flex-col rounded-xl border bg-stone-100/70 transition-colors",
                dragOver === stage ? "border-emerald-600 bg-emerald-50" : "border-stone-200",
              )}
            >
              <header className="flex items-center justify-between px-3 py-2.5">
                <h2 className="text-xs font-medium text-stone-600">{STAGE_LABELS[stage]}</h2>
                <span className="rounded-full bg-white px-2 text-xs font-medium tabular-nums text-stone-600">{column.length}</span>
              </header>
              <ul className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-2">
                {column.map((c) => (
                  <li
                    key={c.id}
                    draggable={canEdit}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", c.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    className={cx("animate-rise rounded-lg border border-stone-200 bg-white p-3 shadow-xs transition-[box-shadow,border-color] hover:border-stone-300 hover:shadow-sm", canEdit && "cursor-grab active:cursor-grabbing")}
                  >
                    <Link href={`/enquiries/${c.id}`} className="block text-sm font-medium text-stone-900 hover:text-emerald-800">
                      {c.title}
                    </Link>
                    <p className="mt-0.5 truncate text-xs text-stone-600">{c.customer}</p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <PriorityBadge priority={c.priority} />
                      <span className="truncate text-xs text-stone-500">{c.assignee ?? "Unassigned"}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-stone-500">
                      <span className="font-mono">{c.code}</span>
                      {c.followUp && <span className={c.overdue ? "font-medium text-red-600" : ""}>{c.overdue ? "Overdue · " : ""}{c.followUp}</span>}
                    </div>
                    {canEdit && (
                      // Keyboard / touch alternative to drag and drop.
                      <select
                        aria-label={`Move ${c.code} to stage`}
                        value={c.stage}
                        onChange={(e) => move(c.id, e.target.value as EnquiryStage)}
                        className="mt-2 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs text-stone-700"
                      >
                        {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
                      </select>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
