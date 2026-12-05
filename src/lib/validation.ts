import { z } from "zod";
import { CustomerCategory, EnquiryStage, InteractionType, LeadSource, Priority, Role } from "@/generated/prisma/enums";
import { dateKeyToDbDate, fromDateTimeLocalValue } from "@/lib/time";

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
