// Quotation currencies and the tax regime that goes with each. Client-safe.

export const CURRENCIES = ["INR", "AED"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const CURRENCY_INFO: Record<
  Currency,
  { label: string; country: string; locale: string; tax: "GST" | "VAT"; taxIdLabel: string; rates: number[]; defaultRate: number; major: string; minor: string }
> = {
  INR: { label: "INR (₹) · India GST", country: "India", locale: "en-IN", tax: "GST", taxIdLabel: "GSTIN", rates: [0, 5, 12, 18, 28], defaultRate: 12, major: "Rupees", minor: "Paise" },
  // UAE VAT: 5% standard rate; 0% for zero-rated supplies such as exports.
  AED: { label: "AED · UAE VAT", country: "UAE", locale: "en-AE", tax: "VAT", taxIdLabel: "TRN", rates: [0, 5], defaultRate: 5, major: "UAE Dirhams", minor: "Fils" },
};

export function isCurrency(v: unknown): v is Currency {
  return typeof v === "string" && (CURRENCIES as readonly string[]).includes(v);
}

export function asCurrency(v: unknown): Currency {
  return isCurrency(v) ? v : "INR";
}

const UAE = /\b(uae|u\.a\.e|united arab emirates|emirates|dubai|abu dhabi|sharjah|ajman|ras al khaimah|fujairah|umm al quwain)\b/i;

/** Default quotation currency for a customer: AED when they're in the UAE. */
export function currencyForCustomer(c: { country?: string | null; state?: string | null; city?: string | null }): Currency {
  return [c.country, c.state, c.city].some((v) => v && UAE.test(v)) ? "AED" : "INR";
}
