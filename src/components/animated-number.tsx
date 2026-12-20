"use client";

import { useEffect, useRef } from "react";
import { formatMoneyExact } from "@/lib/money";

/**
 * Renders a money figure and, when the value changes after mount (a payment is
 * recorded, a refund removed), tweens from the old figure to the new one so the
 * change is visible. First render shows the final value, so nothing flickers.
 */
export function AnimatedMoney({ value, currency, className }: { value: number; currency: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);

  useEffect(() => {
    const el = ref.current;
    const from = shown.current;
    if (!el || from === value) return;
    shown.current = value;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.textContent = formatMoneyExact(value, currency);
      return;
    }
    const start = performance.now();
    const duration = 700;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = formatMoneyExact(Math.round((from + (value - from) * eased) * 100) / 100, currency);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, currency]);

  return (
    <span ref={ref} className={className}>
      {formatMoneyExact(value, currency)}
    </span>
  );
}
