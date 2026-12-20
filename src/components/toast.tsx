"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Check, CircleAlert } from "lucide-react";
import { cx } from "@/components/ui";

type Toast = { id: number; message: string; tone: "success" | "error"; leaving?: boolean };

// Tiny module-level store so any client component can call toast() without context.
let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const EMPTY: Toast[] = [];

function remove(id: number) {
  toasts = toasts.map((t) => (t.id === id ? { ...t, leaving: true } : t));
  emit();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    emit();
  }, 160);
}

/** Show a short confirmation in the corner, e.g. toast("Payment recorded"). */
export function toast(message: string, tone: Toast["tone"] = "success") {
  const id = nextId++;
  toasts = [...toasts.slice(-2), { id, message: message.replace(/\.$/, ""), tone }];
  emit();
  setTimeout(() => remove(id), tone === "error" ? 6000 : 3200);
}

/** Fires a toast when a useActionState result reports success. */
export function useActionToast(state: { ok?: boolean; message?: string } | undefined, fallback: string) {
  useEffect(() => {
    if (state?.ok) toast(state.message ?? fallback);
  }, [state, fallback]);
}

export function Toaster() {
  const items = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => toasts,
    () => EMPTY,
  );
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
      {items.map((t) => {
        const Icon = t.tone === "error" ? CircleAlert : Check;
        return (
          <div
            key={t.id}
            className={cx(
              "pointer-events-auto flex items-start gap-2.5 rounded-xl bg-emerald-950 px-4 py-3 text-sm text-white shadow-[0_8px_24px_-8px_rgba(20,17,13,0.35)] transition-[opacity,transform] duration-150",
              t.leaving ? "translate-y-1 opacity-0" : "animate-pop",
            )}
          >
            <Icon aria-hidden size={16} strokeWidth={1.5} className={cx("mt-0.5 shrink-0", t.tone === "error" ? "text-red-300" : "text-brass-300")} />
            <span className="min-w-0 flex-1">{t.message}</span>
          </div>
        );
      })}
    </div>
  );
}
