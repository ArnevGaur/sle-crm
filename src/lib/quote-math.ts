// Quotation arithmetic, shared by the browser (live totals) and the server
// (authoritative totals). Everything is computed in whole paise to avoid
// floating-point drift, then converted back to rupees with 2 decimals.

export type LineInput = {
  quantity: number;
  unitPrice: number; // rupees, excl. tax
  discount: number; // rupees off this line (not per unit)
  taxRatePct: number; // e.g. 12 for 12% GST
};

export type LineTotals = {
  gross: number; // qty × unit price
  discount: number;
  taxable: number; // gross − discount
  tax: number;
  total: number; // taxable + tax
};

export type QuoteTotals = {
  subtotal: number; // Σ gross
  discountTotal: number;
  taxable: number;
  taxTotal: number;
  shipping: number;
  grandTotal: number;
  /** Tax grouped by rate, for the GST summary. */
  taxByRate: { rate: number; taxable: number; tax: number }[];
};

const paise = (rupees: number) => Math.round(rupees * 100);
const rupees = (p: number) => p / 100;

export function lineTotals(l: LineInput): LineTotals {
  const gross = Math.round(l.quantity * paise(l.unitPrice));
  const discount = Math.min(Math.max(0, paise(l.discount)), gross);
  const taxable = gross - discount;
  const tax = Math.round((taxable * l.taxRatePct) / 100);
  return { gross: rupees(gross), discount: rupees(discount), taxable: rupees(taxable), tax: rupees(tax), total: rupees(taxable + tax) };
}

export function quoteTotals(lines: LineInput[], shipping: number): QuoteTotals {
  let gross = 0, discount = 0, taxable = 0, tax = 0;
  const byRate = new Map<number, { taxable: number; tax: number }>();
  for (const l of lines) {
    const t = lineTotals(l);
    gross += paise(t.gross);
    discount += paise(t.discount);
    taxable += paise(t.taxable);
    tax += paise(t.tax);
    const r = byRate.get(l.taxRatePct) ?? { taxable: 0, tax: 0 };
    r.taxable += paise(t.taxable);
    r.tax += paise(t.tax);
    byRate.set(l.taxRatePct, r);
  }
  const ship = Math.max(0, paise(shipping));
  return {
    subtotal: rupees(gross),
    discountTotal: rupees(discount),
    taxable: rupees(taxable),
    taxTotal: rupees(tax),
    shipping: rupees(ship),
    grandTotal: rupees(taxable + tax + ship),
    taxByRate: [...byRate.entries()]
      .filter(([rate]) => rate > 0)
      .sort(([a], [b]) => a - b)
      .map(([rate, v]) => ({ rate, taxable: rupees(v.taxable), tax: rupees(v.tax) })),
  };
}

/**
 * Discount typed by staff: "10%" means 10% of the line's gross amount,
 * anything else is rupees ("500", "₹1,200"). Returns rupees, or null if invalid.
 */
export function parseDiscount(input: string, gross: number): number | null {
  const t = input.replace(/[,₹\s]/g, "");
  if (!t) return 0;
  const pct = /^(\d+(?:\.\d+)?)%$/.exec(t);
  if (pct) {
    const p = Number(pct[1]);
    return p > 100 ? null : Math.round(gross * p) / 100;
  }
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}
