import { z } from "zod";
import { CustomerCategory, EnquiryStage, InteractionType, LeadSource, OrderStatus, PaymentMethod, PaymentType, Priority, Role } from "@/generated/prisma/enums";
import { dateKeyToDbDate, fromDateTimeLocalValue } from "@/lib/time";
import { CURRENCIES } from "@/lib/currency";
import { isImageRef } from "@/lib/quote-image";

/**
 * Matching key for phone numbers: the last 10 digits. "+91 98765 43210",
 * "098765 43210" and "9876543210" all become "9876543210", so duplicates are
 * caught however the number was typed. Shorter inputs (partial searches) pass through.
 */
export function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, "").slice(-10);
}

const optionalText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const requiredText = (label: string, max = 200) =>
  z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`).max(max);

// Unticked checkboxes are absent from FormData, so the key must be optional.
const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on" || v === "true");

const optionalDate = z
  .string()
  .optional()
  .nullable()
  .transform((v, ctx) => {
    if (!v) return null;
    const d = dateKeyToDbDate(v);
    if (!d) {
      ctx.addIssue({ code: "custom", message: "Invalid date" });
      return z.NEVER;
    }
    return d;
  });

const optionalDateTime = z
  .string()
  .optional()
  .nullable()
  .transform((v, ctx) => {
    if (!v) return null;
    const d = fromDateTimeLocalValue(v);
    if (!d) {
      ctx.addIssue({ code: "custom", message: "Invalid date/time" });
      return z.NEVER;
    }
    return d;
  });

export const customerSchema = z.object({
  name: requiredText("Name", 120),
  phone: requiredText("Phone", 30).refine((v) => normalizePhone(v).length >= 7, "Enter a valid phone number"),
  altPhone: optionalText(30),
  email: optionalText(200).refine((v) => v === null || z.email().safeParse(v).success, "Enter a valid email"),
  businessName: optionalText(200),
  gstin: optionalText(20),
  addressLine: optionalText(300),
  city: optionalText(100),
  state: optionalText(100),
  country: optionalText(100),
  pincode: optionalText(12),
  category: z.enum(CustomerCategory),
  source: z.enum(LeadSource),
  notes: optionalText(4000),
  emailOptIn: checkbox,
  whatsappOptIn: checkbox,
});
export type CustomerInput = z.infer<typeof customerSchema>;

export const enquirySchema = z.object({
  source: z.enum(LeadSource),
  receivedAt: optionalDateTime,
  productInterest: requiredText("Interested product", 300),
  productCategory: optionalText(120),
  description: optionalText(4000),
  priority: z.enum(Priority),
  assignedToId: optionalText(40),
  nextFollowUpOn: optionalDate,
});
export type EnquiryInput = z.infer<typeof enquirySchema>;

export const stageChangeSchema = z
  .object({
    enquiryId: z.string().min(1),
    stage: z.enum(EnquiryStage),
    note: optionalText(1000),
    lostReason: optionalText(500),
  })
  .refine((v) => v.stage !== "LOST" || !!v.lostReason, {
    message: "Give a reason when marking an enquiry as lost",
    path: ["lostReason"],
  });

export const interactionSchema = z.object({
  customerId: z.string().min(1),
  enquiryId: optionalText(40),
  type: z.enum(InteractionType).refine((t) => t !== "SYSTEM", "Choose an interaction type"),
  summary: requiredText("Summary", 4000),
  occurredAt: optionalDateTime,
});

const optionalMoney = z
  .string()
  .optional()
  .nullable()
  .transform((v, ctx) => {
    const t = (v ?? "").replace(/[,₹\s]/g, "");
    if (!t) return null;
    const n = Number(t);
    if (!Number.isFinite(n) || n < 0 || n > 9_999_999_999) {
      ctx.addIssue({ code: "custom", message: "Enter an amount, e.g. 25000" });
      return z.NEVER;
    }
    return Math.round(n * 100) / 100;
  });

export const requirementItemSchema = z.object({
  productName: requiredText("Product", 200),
  productCategory: optionalText(120),
  quantity: z.coerce
    .number({ error: "Enter a quantity" })
    .int("Whole numbers only")
    .min(1, "At least 1")
    .max(10_000_000, "Too large"),
  specifications: optionalText(2000),
});

export const requirementSchema = z.object({
  customerId: z.string({ error: "Choose a customer" }).trim().min(1, "Choose a customer"),
  enquiryId: optionalText(40),
  customization: optionalText(4000),
  deliveryLocation: optionalText(500),
  expectedDeliveryOn: optionalDate,
  budget: optionalMoney,
  remarks: optionalText(4000),
  items: z
    .string()
    .transform((v, ctx) => {
      try {
        return JSON.parse(v) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "Invalid items" });
        return z.NEVER;
      }
    })
    .pipe(z.array(requirementItemSchema).min(1, "Add at least one product").max(100, "Up to 100 products per sheet")),
});
export type RequirementInput = z.infer<typeof requirementSchema>;

const jsonArray = <T extends z.ZodType>(item: T, min: string, max: number) =>
  z
    .string()
    .transform((v, ctx) => {
      try {
        return JSON.parse(v) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "Invalid items" });
        return z.NEVER;
      }
    })
    .pipe(z.array(item).min(1, min).max(max, `Up to ${max} lines`));

const money = (label: string) =>
  z.coerce.number({ error: `Enter ${label}` }).min(0, `${label} can't be negative`).max(9_999_999_999, "Too large");

export const quotationItemSchema = z
  .object({
    productId: z.string().trim().max(40).nullable().optional().transform((v) => v || null),
    description: requiredText("Description", 1000),
    quantity: z.coerce.number({ error: "Enter a quantity" }).int("Whole numbers only").min(1, "At least 1").max(10_000_000, "Too large"),
    unitPrice: money("a price"),
    discount: money("a discount"),
    taxRatePct: z.coerce.number({ error: "Enter GST %" }).min(0, "0–100").max(100, "0–100"),
    imageUrl: z
      .string()
      .trim()
      .nullable()
      .optional()
      .transform((v) => v || null)
      .refine((v) => v === null || isImageRef(v), "Picture couldn't be used. Upload it again"),
  })
  .refine((l) => l.discount <= l.quantity * l.unitPrice + 0.001, { message: "Discount is more than the line amount", path: ["discount"] });
export type QuotationItemInput = z.infer<typeof quotationItemSchema>;

export const quotationSchema = z
  .object({
    customerId: z.string({ error: "Choose a customer" }).trim().min(1, "Choose a customer"),
    currency: z.enum(CURRENCIES, { error: "Choose INR or AED" }),
    enquiryId: optionalText(40),
    requirementSheetId: optionalText(40),
    issuedOn: optionalDate.refine((v) => v !== null, "Enter the quotation date"),
    validUntil: optionalDate,
    shipping: optionalMoney.transform((v) => v ?? 0),
    terms: optionalText(8000),
    notes: optionalText(4000),
    items: jsonArray(quotationItemSchema, "Add at least one line", 200),
  })
  .refine((q) => !q.validUntil || !q.issuedOn || q.validUntil >= q.issuedOn, { message: "Must be on or after the quotation date", path: ["validUntil"] });

const positiveMoney = (label: string) =>
  z.coerce
    .number({ error: `Enter ${label}` })
    .gt(0, `Enter ${label}`)
    .max(9_999_999_999, "Too large")
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "At most 2 decimal places");

export const paymentSchema = z.object({
  type: z.enum(PaymentType, { error: "Choose a payment type" }),
  method: z.enum(PaymentMethod, { error: "Choose how it was paid" }),
  amount: positiveMoney("the amount"),
  paidOn: optionalDate.refine((v) => v !== null, "Enter the payment date"),
  reference: optionalText(120),
  notes: optionalText(1000),
});
export type PaymentInput = z.infer<typeof paymentSchema>;

const deliveryFields = {
  expectedDeliveryOn: optionalDate,
  deliveryAddress: optionalText(1000),
  notes: optionalText(4000),
};

export const orderCreateSchema = z
  .object({
    quotationId: requiredText("Quotation", 40),
    orderedOn: optionalDate.refine((v) => v !== null, "Enter the order date"),
    ...deliveryFields,
    // Optional advance taken at the time of ordering.
    advanceAmount: optionalMoney,
    advanceMethod: z.enum(PaymentMethod).optional().or(z.literal("")).transform((v) => v || null),
    advancePaidOn: optionalDate,
    advanceReference: optionalText(120),
  })
  .refine((o) => !o.advanceAmount || o.advanceMethod, { message: "Choose how the advance was paid", path: ["advanceMethod"] })
  .refine((o) => !o.expectedDeliveryOn || !o.orderedOn || o.expectedDeliveryOn >= o.orderedOn, { message: "Must be on or after the order date", path: ["expectedDeliveryOn"] });

export const orderDetailsSchema = z
  .object({
    ...deliveryFields,
    dispatchedOn: optionalDate,
    courier: optionalText(120),
    trackingNumber: optionalText(120),
    deliveredOn: optionalDate,
  })
  .refine((o) => !o.deliveredOn || !o.dispatchedOn || o.deliveredOn >= o.dispatchedOn, { message: "Must be on or after the dispatch date", path: ["deliveredOn"] });

export const orderStatusSchema = z.enum(OrderStatus);

export const productSchema = z.object({
  name: requiredText("Name", 200),
  sku: optionalText(60),
  category: optionalText(120),
  description: optionalText(2000),
  unitPrice: optionalMoney.refine((v) => v !== null, "Enter a price"),
  unitPriceAed: optionalMoney,
  taxRatePct: z.coerce.number({ error: "Enter GST %" }).min(0, "0–100").max(100, "0–100"),
  imageUrl: optionalText(600).refine((v) => v === null || isImageRef(v), "Photo couldn't be used. Upload it again"),
  active: checkbox,
});

export const companySettingsSchema = z.object({
  name: requiredText("Business name", 200),
  addressLine: optionalText(300),
  city: optionalText(100),
  state: optionalText(100),
  pincode: optionalText(12),
  gstin: optionalText(20),
  phone: optionalText(40),
  email: optionalText(200).refine((v) => v === null || z.email().safeParse(v).success, "Enter a valid email"),
  website: optionalText(200),
  bankDetails: optionalText(1000),
  defaultTerms: optionalText(8000),
  validityDays: z.coerce.number({ error: "Enter a number of days" }).int().min(1, "At least 1 day").max(365, "Up to 365 days"),
  // Letterhead for AED (UAE) quotations.
  uaeName: optionalText(200),
  uaeAddressLine: optionalText(300),
  uaeCity: optionalText(100),
  uaeTrn: optionalText(20).refine((v) => v === null || /^\d{15}$/.test(v.replace(/\s/g, "")), "A UAE TRN is 15 digits"),
  uaePhone: optionalText(40),
  uaeEmail: optionalText(200).refine((v) => v === null || z.email().safeParse(v).success, "Enter a valid email"),
  uaeBankDetails: optionalText(1000),
  uaeTerms: optionalText(8000),
});
export type CompanySettings = z.infer<typeof companySettingsSchema>;

export const userCreateSchema = z.object({
  name: requiredText("Name", 120),
  email: z.email("Enter a valid email").trim().toLowerCase(),
  role: z.enum(Role),
  password: z.string().min(10, "Password must be at least 10 characters").max(200),
});

export const userUpdateSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(Role),
  active: checkbox,
  password: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || v.length >= 10, "Password must be at least 10 characters"),
});

/** Turn FormData into a plain object (single values only). */
export function formToObject(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    if (typeof v === "string" && !k.startsWith("$ACTION")) out[k] = v;
  }
  return out;
}

export type FormState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  values?: Record<string, string>;
  message?: string;
};

export function invalid(error: z.ZodError, values: Record<string, string>): FormState {
  return {
    error: "Please fix the highlighted fields.",
    fieldErrors: z.flattenError(error).fieldErrors as Record<string, string[]>,
    values,
  };
}

// ── Marketing campaigns ─────────────────────────────────────────────────────

export const campaignSchema = z
  .object({
    name: requiredText("Campaign name", 120),
    channel: z.enum(["EMAIL", "WHATSAPP"], { error: "Choose email or WhatsApp" }),
    audience: z.string().default("{}"),
    subject: optionalText(150),
    body: z.string().trim().min(1, "Write the message").max(4000, "Keep the message under 4,000 characters"),
    ctaLabel: optionalText(40),
    ctaUrl: optionalText(500).pipe(z.url({ protocol: /^https?$/, error: "Enter a full link starting with https://" }).nullable()),
    waTemplate: optionalText(100).pipe(z.string().regex(/^[a-z0-9_]+$/, "Template names use lowercase letters, numbers and _").nullable()),
    waLanguage: optionalText(10),
  })
  .superRefine((v, ctx) => {
    if (v.channel === "EMAIL" && !v.subject) ctx.addIssue({ code: "custom", path: ["subject"], message: "Add a subject line" });
    if (v.ctaLabel && !v.ctaUrl) ctx.addIssue({ code: "custom", path: ["ctaUrl"], message: "Add the link for the button" });
    if (v.ctaUrl && !v.ctaLabel) ctx.addIssue({ code: "custom", path: ["ctaLabel"], message: "Add the button text" });
  });
