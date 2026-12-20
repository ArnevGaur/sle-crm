import "server-only";
import { db } from "@/lib/db";
import { dbDateToKey, todayDbDate } from "@/lib/time";
import type { QuoteLineValue, QuoteProduct } from "@/components/forms/quotation-form";
import { DEFAULT_UAE_TERMS, getCompanySettings } from "@/server/settings";
import { CURRENCY_INFO, type Currency } from "@/lib/currency";
import { letterheadFor } from "@/lib/letterhead";
import type { CompanySettings } from "@/lib/validation";
import { enquiriesForCustomer } from "@/server/queries/requirements";

export async function quoteProducts(): Promise<QuoteProduct[]> {
  const rows = await db.product.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    sku: p.sku,
    category: p.category,
    imageUrl: p.imageUrl,
    description: p.description,
    unitPrice: Number(p.unitPrice),
    unitPriceAed: p.unitPriceAed === null ? null : Number(p.unitPriceAed),
    taxRatePct: Number(p.taxRatePct),
  }));
}

export async function customerLinks(customerId: string) {
  const [enquiries, sheets] = await Promise.all([
    enquiriesForCustomer(customerId),
    db.requirementSheet.findMany({ where: { customerId }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, code: true, enquiryId: true } }),
  ]);
  return { enquiries, sheets };
}

/** Default terms for each currency (UAE terms fall back to built-in AED wording). */
export function termsByCurrency(settings: CompanySettings): Record<Currency, string | null> {
  return { INR: letterheadFor(settings, "INR").defaultTerms, AED: letterheadFor(settings, "AED", DEFAULT_UAE_TERMS).defaultTerms };
}

export async function newQuoteDates() {
  const settings = await getCompanySettings();
  const today = todayDbDate();
  return {
    settings,
    issuedOn: dbDateToKey(today),
    validUntil: dbDateToKey(new Date(today.getTime() + settings.validityDays * 86_400_000)),
  };
}

/** Turn a requirement sheet into starting quotation lines, priced from the catalogue where linked. */
export async function linesFromRequirement(sheetId: string, currency: Currency): Promise<{ customerId: string; enquiryId: string | null; lines: QuoteLineValue[] } | null> {
  const sheet = await db.requirementSheet.findUnique({
    where: { id: sheetId },
    select: {
      customerId: true,
      enquiryId: true,
      customization: true,
      items: { orderBy: { sortOrder: "asc" }, include: { product: true } },
    },
  });
  if (!sheet) return null;
  return {
    customerId: sheet.customerId,
    enquiryId: sheet.enquiryId,
    lines: sheet.items.map((i) => ({
      productId: i.productId,
      description: [i.productName, i.specifications].filter(Boolean).join("\n"),
      quantity: String(i.quantity),
      unitPrice: !i.product ? "" : currency === "AED" ? (i.product.unitPriceAed?.toString() ?? "") : i.product.unitPrice.toString(),
      discount: "",
      taxRatePct: currency === "AED" ? String(CURRENCY_INFO.AED.defaultRate) : i.product ? i.product.taxRatePct.toString() : String(CURRENCY_INFO.INR.defaultRate),
      imageUrl: i.product?.imageUrl ?? null,
    })),
  };
}
