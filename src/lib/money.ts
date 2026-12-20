import { APP_CURRENCY } from "@/lib/time";
import { CURRENCY_INFO, isCurrency } from "@/lib/currency";

type Amount = number | string | { toString(): string } | null | undefined;

const toNumber = (v: Amount) => (v === null || v === undefined || v === "" ? null : Number(v.toString()));

const cache = new Map<string, Intl.NumberFormat>();
function fmt(currency: string, exact: boolean) {
  const key = `${currency}:${exact}`;
  let f = cache.get(key);
  if (!f) {
    const locale = isCurrency(currency) ? CURRENCY_INFO[currency].locale : "en-IN";
    f = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: exact ? 2 : 0,
      maximumFractionDigits: exact ? 2 : 0,
    });
    cache.set(key, f);
  }
  return f;
}

/** ₹25,000 / AED 25,000 — for lists and summaries. */
export function formatMoney(v: Amount, currency: string = APP_CURRENCY): string {
  const n = toNumber(v);
  return n === null || Number.isNaN(n) ? "—" : fmt(currency, false).format(n);
}

/** ₹25,000.50 / AED 25,000.50 — for quotations, orders and payments. */
export function formatMoneyExact(v: Amount, currency: string = APP_CURRENCY): string {
  const n = toNumber(v);
  return n === null || Number.isNaN(n) ? "—" : fmt(currency, true).format(n);
}
