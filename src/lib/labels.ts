// Display labels for enums. Client-safe (enums import has no runtime deps).
import type {
  CustomerCategory,
  EnquiryStage,
  InteractionType,
  LeadSource,
  Priority,
  Role,
} from "@/generated/prisma/enums";

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  MANAGEMENT: "Management",
  SALES: "Sales",
  ACCOUNTS: "Accounts",
  MARKETING: "Marketing",
};

export const CATEGORY_LABELS: Record<CustomerCategory, string> = {
  INDIVIDUAL: "Individual",
  BUSINESS: "Business",
  CORPORATE: "Corporate",
  RESELLER: "Reseller",
  WHOLESALE: "Wholesale",
  OTHER: "Other",
};

export const SOURCE_LABELS: Record<LeadSource, string> = {
  WEBSITE: "Website",
  WHATSAPP: "WhatsApp",
  PHONE: "Phone call",
  EMAIL: "Email",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  REFERRAL: "Referral",
  WALK_IN: "Walk-in",
  EXHIBITION: "Exhibition / event",
  SHOPIFY: "Shopify store",
  OTHER: "Other",
};

// Order matters: this is the pipeline left-to-right.
export const STAGES: EnquiryStage[] = [
  "NEW",
  "CONTACTED",
  "REQUIREMENT_RECEIVED",
  "QUOTATION_PENDING",
  "QUOTATION_SENT",
  "NEGOTIATION",
  "CONVERTED",
  "LOST",
];

export const STAGE_LABELS: Record<EnquiryStage, string> = {
  NEW: "New Enquiry",
  CONTACTED: "Contacted",
  REQUIREMENT_RECEIVED: "Requirement Received",
  QUOTATION_PENDING: "Quotation Pending",
  QUOTATION_SENT: "Quotation Sent",
  NEGOTIATION: "Negotiation",
  CONVERTED: "Converted",
  LOST: "Lost",
};

export const OPEN_STAGES: EnquiryStage[] = STAGES.filter((s) => s !== "CONVERTED" && s !== "LOST");

export const STAGE_STYLES: Record<EnquiryStage, string> = {
  NEW: "bg-sky-50 text-sky-800 ring-sky-200",
  CONTACTED: "bg-indigo-50 text-indigo-800 ring-indigo-200",
  REQUIREMENT_RECEIVED: "bg-violet-50 text-violet-800 ring-violet-200",
  QUOTATION_PENDING: "bg-amber-50 text-amber-800 ring-amber-200",
  QUOTATION_SENT: "bg-orange-50 text-orange-800 ring-orange-200",
  NEGOTIATION: "bg-fuchsia-50 text-fuchsia-800 ring-fuchsia-200",
  CONVERTED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  LOST: "bg-stone-100 text-stone-600 ring-stone-200",
};

export const PRIORITIES: Priority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];

export const PRIORITY_LABELS: Record<Priority, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  URGENT: "Urgent",
};

export const PRIORITY_STYLES: Record<Priority, string> = {
  LOW: "bg-stone-100 text-stone-600 ring-stone-200",
  MEDIUM: "bg-sky-50 text-sky-800 ring-sky-200",
  HIGH: "bg-amber-50 text-amber-800 ring-amber-200",
  URGENT: "bg-red-50 text-red-700 ring-red-200",
};

export const INTERACTION_LABELS: Record<InteractionType, string> = {
  CALL: "Call",
  WHATSAPP: "WhatsApp",
  EMAIL: "Email",
  MEETING: "Meeting",
  NOTE: "Note",
  SYSTEM: "System",
};

export function options<T extends string>(labels: Record<T, string>) {
  return (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
}
