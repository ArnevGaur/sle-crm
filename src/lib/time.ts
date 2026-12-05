// Every date shown or interpreted by the CRM uses one business timezone, so that
// "today", "overdue" and typed-in times mean the same thing for every user and
// match between the server render and the browser.
export const APP_TIMEZONE = process.env.APP_TIMEZONE || "Asia/Kolkata";
export const APP_CURRENCY = process.env.APP_CURRENCY || "INR";

function parts(date: Date, timeZone = APP_TIMEZONE) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const out: Record<string, number> = {};
  for (const p of fmt.formatToParts(date)) if (p.type !== "literal") out[p.type] = Number(p.value);
  return out as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" for the given instant in the business timezone. */
export function toDateKey(date: Date): string {
  const p = parts(date);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Value for <input type="datetime-local"> in the business timezone. */
export function toDateTimeLocalValue(date: Date): string {
  const p = parts(date);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Parse a datetime-local string ("2026-12-05T14:30") as business-timezone wall time. */
export function fromDateTimeLocalValue(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const wallAsUtc = Date.UTC(y, mo - 1, d, h, mi);
  // Offset of the business timezone at (approximately) that instant; re-check once for DST edges.
  let guess = wallAsUtc - offsetMs(new Date(wallAsUtc));
  guess = wallAsUtc - offsetMs(new Date(guess));
  return new Date(guess);
}

function offsetMs(date: Date): number {
  const p = parts(date);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * Date-only columns (@db.Date) are stored as midnight UTC of that calendar day.
 * "2026-12-05" -> 2026-12-05T00:00:00Z.
 */
export function dateKeyToDbDate(key: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const d = new Date(`${key}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Inverse of dateKeyToDbDate. */
export function dbDateToKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Today's calendar date in the business timezone, as a @db.Date value. */
export function todayDbDate(now = new Date()): Date {
  return dateKeyToDbDate(toDateKey(now))!;
}

export function formatDateTime(date: Date | null | undefined): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: APP_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function formatDate(date: Date | null | undefined): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: APP_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

/** For @db.Date columns: format the stored calendar day without shifting it. */
export function formatDbDate(date: Date | null | undefined): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}
