import Link from "next/link";
import type { InteractionType } from "@/generated/prisma/enums";
import { INTERACTION_LABELS } from "@/lib/labels";
import { formatDateTime } from "@/lib/time";
import { cx } from "@/components/ui";

type Item = {
  id: string;
  type: InteractionType;
  summary: string;
  occurredAt: Date;
  user: { name: string } | null;
  enquiry?: { id: string; code: string } | null;
};

const DOT: Record<InteractionType, string> = {
  CALL: "bg-emerald-700",
  WHATSAPP: "bg-emerald-500",
  EMAIL: "bg-emerald-300",
  MEETING: "bg-brass-500",
  NOTE: "bg-stone-500",
  SYSTEM: "bg-stone-300",
};

export function Timeline({ items, showEnquiry }: { items: Item[]; showEnquiry?: boolean }) {
  if (items.length === 0) return <p className="text-sm text-stone-500">No activity yet.</p>;
  return (
    <ol className="space-y-4">
      {items.map((i) => (
        <li key={i.id} className="flex gap-3">
          <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", DOT[i.type])} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className={cx("text-sm whitespace-pre-line break-words", i.type === "SYSTEM" ? "text-stone-500" : "text-stone-900")}>{i.summary}</p>
            <p className="mt-0.5 text-xs text-stone-500">
              {INTERACTION_LABELS[i.type]} · {formatDateTime(i.occurredAt)}
              {i.user && ` · ${i.user.name}`}
              {showEnquiry && i.enquiry && (
                <>
                  {" · "}
                  <Link href={`/enquiries/${i.enquiry.id}`} className="text-emerald-800 hover:underline">{i.enquiry.code}</Link>
                </>
              )}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
