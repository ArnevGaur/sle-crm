import { formatMoney } from "@/lib/money";
import { cx } from "@/components/ui";

type Point = { month: string; amount: number };

const monthName = (key: string, style: "short" | "long") =>
  new Intl.DateTimeFormat("en-IN", { month: style, timeZone: "UTC" }).format(new Date(`${key}-01T00:00:00Z`));
const compact = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", notation: "compact", maximumFractionDigits: 1 });

/** Rounds up to 1, 2, 2.5 or 5 × 10^n so gridlines land on readable values. */
function niceCeil(v: number) {
  if (v <= 0) return 1000;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

/**
 * Net INR received per month. One series, so no legend: the current month is
 * the accent and the rest stay neutral. Each bar shows its exact figure on
 * hover or keyboard focus, and a visually hidden table carries the same data.
 */
export function PaymentsChart({ data, note }: { data: Point[]; note?: string }) {
  const current = data[data.length - 1];
  const previous = data[data.length - 2];
  const max = niceCeil(Math.max(...data.map((d) => d.amount)));
  const ticks = [max, max / 2, 0];
  const change = previous && previous.amount > 0 ? Math.round(((current.amount - previous.amount) / previous.amount) * 100) : null;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm text-stone-500">Received in {monthName(current.month, "long")}</p>
          <p className="mt-1 text-[28px] leading-8 text-stone-900 tabular-nums">{formatMoney(current.amount, "INR")}</p>
        </div>
        {previous && (
          <p className="text-xs text-stone-500">
            {change === null
              ? `${formatMoney(previous.amount, "INR")} in ${monthName(previous.month, "long")}`
              : `${change >= 0 ? "+" : "−"}${Math.abs(change)}% vs ${monthName(previous.month, "long")}`}
          </p>
        )}
      </div>

      <div className="mt-6 flex gap-3" aria-hidden>
        <div className="flex h-44 flex-col justify-between pb-6 text-right font-mono text-[11px] text-stone-400 tabular-nums">
          {ticks.map((t) => <span key={t} className="-translate-y-1/2 leading-none">{compact.format(t)}</span>)}
        </div>
        <div className="relative h-44 flex-1">
          {/* gridlines */}
          <div className="absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between">
            {ticks.map((t) => <div key={t} className={cx("h-px", t === 0 ? "bg-stone-900/15" : "bg-stone-900/[0.06]")} />)}
          </div>
          <div className="absolute inset-x-0 top-0 bottom-0 flex items-stretch gap-3 sm:gap-6">
            {data.map((d, i) => {
              const isCurrent = i === data.length - 1;
              const h = Math.max(0, d.amount) / max;
              return (
                <div key={d.month} className="group relative flex flex-1 flex-col items-center" tabIndex={0} aria-label={`${monthName(d.month, "long")}: ${formatMoney(d.amount, "INR")}`}>
                  <div className="relative flex w-full flex-1 items-end justify-center pb-6">
                    <div
                      className={cx(
                        "relative w-full max-w-12 origin-bottom animate-grow-y rounded-t-[4px] transition-colors",
                        isCurrent ? "bg-emerald-700" : "bg-stone-300 group-hover:bg-stone-400 group-focus-visible:bg-stone-400",
                      )}
                      style={{ height: `${h * 100}%`, minHeight: d.amount > 0 ? 2 : 0, ["--delay" as string]: `${150 + i * 60}ms` }}
                    >
                      <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 translate-y-1 rounded-lg bg-stone-900 px-2.5 py-1.5 text-xs whitespace-nowrap text-white opacity-0 transition-[opacity,transform] group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100">
                        <span className="text-white/60">{monthName(d.month, "short")}</span> {formatMoney(d.amount, "INR")}
                      </div>
                    </div>
                  </div>
                  <span className={cx("absolute bottom-0 text-xs", isCurrent ? "text-stone-900" : "text-stone-500")}>{monthName(d.month, "short")}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {note && <p className="mt-4 text-xs text-stone-500">{note}</p>}

      <table className="sr-only">
        <caption>Net payments received per month, INR</caption>
        <thead><tr><th>Month</th><th>Received</th></tr></thead>
        <tbody>{data.map((d) => <tr key={d.month}><td>{monthName(d.month, "long")}</td><td>{formatMoney(d.amount, "INR")}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
