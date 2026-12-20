import type { CompanySettings } from "@/lib/validation";
import { lineTotals, quoteTotals } from "@/lib/quote-math";
import { CURRENCY_INFO, asCurrency, type Currency } from "@/lib/currency";
import { letterheadFor, type Letterhead } from "@/lib/letterhead";

/** Everything needed to print a quotation, as plain values (HTML preview and PDF share it). */
export type QuoteDoc = {
  code: string;
  version: number;
  issuedOn: Date;
  validUntil: Date | null;
  currency: Currency;
  company: Letterhead;
  customer: {
    name: string;
    businessName: string | null;
    phone: string;
    email: string | null;
    gstin: string | null;
    address: string;
    state: string | null;
  };
  items: { description: string; sku: string | null; image: string | null; quantity: number; unitPrice: number; discount: number; taxRatePct: number; taxable: number; tax: number; total: number }[];
  subtotal: number;
  discountTotal: number;
  shipping: number;
  grandTotal: number;
  taxByRate: { rate: number; taxable: number; tax: number }[];
  /** India: "split" = CGST + SGST (same state), "igst" = inter-state, "gst" = unknown. UAE: "vat". */
  taxMode: "split" | "igst" | "gst" | "vat";
  taxIdLabel: string;
  terms: string | null;
  notes: string | null;
};

type Dec = { toString(): string };

export function buildQuoteDoc(
  q: {
    code: string;
    version: number;
    issuedOn: Date;
    validUntil: Date | null;
    currency: string;
    shipping: Dec;
    terms: string | null;
    notes: string | null;
    customer: { name: string; businessName: string | null; phone: string; email: string | null; gstin: string | null; addressLine: string | null; city: string | null; state: string | null; pincode: string | null; country: string | null };
    items: { description: string; quantity: number; unitPrice: Dec; discountAmount: Dec; taxRatePct: Dec; imageUrl: string | null; product: { sku: string | null } | null }[];
  },
  settings: CompanySettings,
  uaeDefaultTerms: string | null = null,
): QuoteDoc {
  const currency = asCurrency(q.currency);
  const company = letterheadFor(settings, currency, uaeDefaultTerms);
  const items = q.items.map((i) => {
    const input = { quantity: i.quantity, unitPrice: Number(i.unitPrice.toString()), discount: Number(i.discountAmount.toString()), taxRatePct: Number(i.taxRatePct.toString()) };
    const t = lineTotals(input);
    return { description: i.description, sku: i.product?.sku ?? null, image: i.imageUrl, ...input, taxable: t.taxable, tax: t.tax, total: t.total };
  });
  const totals = quoteTotals(items, Number(q.shipping.toString()));
  const norm = (s: string | null) => s?.trim().toLowerCase().replace(/\s+/g, " ") || null;
  const a = norm(company.state), b = norm(q.customer.state);
  const taxMode = currency === "AED" ? "vat" : a && b ? (a === b ? "split" : "igst") : "gst";
  const c = q.customer;
  return {
    code: q.code,
    version: q.version,
    issuedOn: q.issuedOn,
    validUntil: q.validUntil,
    currency,
    company,
    customer: {
      name: c.name,
      businessName: c.businessName,
      phone: c.phone,
      email: c.email,
      gstin: c.gstin,
      address: [c.addressLine, c.city, c.state, c.pincode, c.country].filter(Boolean).join(", "),
      state: c.state,
    },
    items,
    subtotal: totals.subtotal,
    discountTotal: totals.discountTotal,
    shipping: totals.shipping,
    grandTotal: totals.grandTotal,
    taxByRate: totals.taxByRate,
    taxMode,
    taxIdLabel: CURRENCY_INFO[currency].taxIdLabel,
    terms: q.terms,
    notes: q.notes,
  };
}

/** Tax rows for the summary: VAT, CGST+SGST halves, IGST, or plain GST. */
export function taxRows(doc: QuoteDoc): { label: string; amount: number }[] {
  const rows: { label: string; amount: number }[] = [];
  for (const t of doc.taxByRate) {
    if (doc.taxMode === "vat") {
      rows.push({ label: `VAT @ ${t.rate}%`, amount: t.tax });
    } else if (doc.taxMode === "split") {
      const half = Math.round((t.tax * 100) / 2) / 100;
      rows.push({ label: `CGST @ ${t.rate / 2}%`, amount: half });
      rows.push({ label: `SGST @ ${t.rate / 2}%`, amount: Math.round((t.tax - half) * 100) / 100 });
    } else {
      rows.push({ label: `${doc.taxMode === "igst" ? "IGST" : "GST"} @ ${t.rate}%`, amount: t.tax });
    }
  }
  return rows;
}

/**
 * Amount in words. INR uses lakh/crore ("Rupees Twelve Lakh … Paise Only");
 * AED uses million/thousand ("UAE Dirhams One Million … Fils Only").
 */
export function amountInWords(amount: number, currency: Currency = "INR"): string {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (n: number) => (n < 20 ? ones[n] : `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ""}`);
  const three = (n: number) => {
    const h = Math.floor(n / 100), r = n % 100;
    return [h ? `${ones[h]} Hundred` : "", r ? two(r) : ""].filter(Boolean).join(" ");
  };
  const western = (n: number): string => {
    if (n === 0) return "Zero";
    const parts: string[] = [];
    for (const [size, name] of [[1e9, "Billion"], [1e6, "Million"], [1e3, "Thousand"]] as const) {
      const chunk = Math.floor(n / size);
      if (chunk) parts.push(`${three(chunk)} ${name}`);
      n %= size;
    }
    if (n) parts.push(three(n));
    return parts.join(" ");
  };
  const words = (n: number): string => {
    if (n === 0) return "Zero";
    const parts: string[] = [];
    const crore = Math.floor(n / 1e7); n %= 1e7;
    const lakh = Math.floor(n / 1e5); n %= 1e5;
    const thousand = Math.floor(n / 1e3); n %= 1e3;
    if (crore) parts.push(`${words(crore)} Crore`);
    if (lakh) parts.push(`${two(lakh)} Lakh`);
    if (thousand) parts.push(`${two(thousand)} Thousand`);
    if (n) parts.push(three(n));
    return parts.join(" ");
  };
  const paiseTotal = Math.round(amount * 100);
  const major = Math.floor(paiseTotal / 100), minor = paiseTotal % 100;
  const info = CURRENCY_INFO[currency];
  const say = currency === "AED" ? western : words;
  return `${info.major} ${say(major)}${minor ? ` and ${two(minor)} ${info.minor}` : ""} Only`;
}
