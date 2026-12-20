import "server-only";
import { db } from "@/lib/db";
import { companySettingsSchema, type CompanySettings } from "@/lib/validation";

const DEFAULT_TERMS = [
  "Prices are in Indian Rupees and include GST as shown.",
  "50% advance to confirm the order; balance before dispatch.",
  "Delivery timelines start from receipt of advance and final design approval.",
  "Handmade products may vary slightly in colour, size and texture.",
].join("\n");

export const DEFAULT_COMPANY: CompanySettings = {
  name: "Soul Love & Earth",
  addressLine: null,
  city: null,
  state: null,
  pincode: null,
  gstin: null,
  phone: null,
  email: null,
  website: null,
  bankDetails: null,
  defaultTerms: DEFAULT_TERMS,
  validityDays: 15,
  uaeName: null,
  uaeAddressLine: null,
  uaeCity: null,
  uaeTrn: null,
  uaePhone: null,
  uaeEmail: null,
  uaeBankDetails: null,
  uaeTerms: null,
};

export const DEFAULT_UAE_TERMS = [
  "Prices are in UAE Dirhams (AED); VAT is shown separately where applicable.",
  "50% advance to confirm the order; balance before dispatch.",
  "Delivery timelines start from receipt of advance and final design approval.",
  "Handmade products may vary slightly in colour, size and texture.",
].join("\n");

/** Letterhead and quotation defaults (Settings → Company & quotations). */
export async function getCompanySettings(): Promise<CompanySettings> {
  const row = await db.appSetting.findUnique({ where: { key: "company" } });
  if (!row) return DEFAULT_COMPANY;
  const parsed = companySettingsSchema.safeParse({ ...DEFAULT_COMPANY, ...(row.value as object) });
  return parsed.success ? parsed.data : DEFAULT_COMPANY;
}
