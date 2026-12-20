// Display labels for enums. Client-safe (enums import has no runtime deps).
import type {
  CustomerCategory,
  EnquiryStage,
  InteractionType,
  LeadSource,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PaymentType,
  Priority,
  QuotationStatus,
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
  NEW: "New enquiry",
  CONTACTED: "Contacted",
  REQUIREMENT_RECEIVED: "Requirement received",
  QUOTATION_PENDING: "Quotation pending",
  QUOTATION_SENT: "Quotation sent",
  NEGOTIATION: "Negotiation",
  CONVERTED: "Converted",
  LOST: "Lost",
};

export const OPEN_STAGES: EnquiryStage[] = STAGES.filter((s) => s !== "CONVERTED" && s !== "LOST");

/** Dot colour per stage: one green ramp that darkens as the enquiry moves forward. */
export const STAGE_STYLES: Record<EnquiryStage, string> = {
  NEW: "bg-emerald-300",
  CONTACTED: "bg-emerald-400",
  REQUIREMENT_RECEIVED: "bg-emerald-500",
  QUOTATION_PENDING: "bg-emerald-600",
  QUOTATION_SENT: "bg-emerald-700",
  NEGOTIATION: "bg-emerald-800",
  CONVERTED: "bg-emerald-900",
  LOST: "bg-stone-300",
};

export const PRIORITIES: Priority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];

export const PRIORITY_LABELS: Record<Priority, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  URGENT: "Urgent",
};

export const PRIORITY_STYLES: Record<Priority, string> = {
  LOW: "bg-stone-300",
  MEDIUM: "bg-stone-500",
  HIGH: "bg-amber-500",
  URGENT: "bg-red-600",
};

export const INTERACTION_LABELS: Record<InteractionType, string> = {
  CALL: "Call",
  WHATSAPP: "WhatsApp",
  EMAIL: "Email",
  MEETING: "Meeting",
  NOTE: "Note",
  SYSTEM: "System",
};

export const QUOTATION_STATUS_LABELS: Record<QuotationStatus, string> = {
  DRAFT: "Draft",
  PENDING_APPROVAL: "Pending approval",
  SENT: "Sent",
  VIEWED: "Viewed",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  REVISED: "Revised",
};

export const QUOTATION_STATUS_STYLES: Record<QuotationStatus, string> = {
  DRAFT: "bg-stone-400",
  PENDING_APPROVAL: "bg-amber-500",
  SENT: "bg-emerald-600",
  VIEWED: "bg-emerald-700",
  ACCEPTED: "bg-emerald-900",
  REJECTED: "bg-red-600",
  REVISED: "bg-stone-300",
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  CONFIRMED: "Confirmed",
  PAYMENT_PENDING: "Awaiting payment",
  PROCESSING: "In production",
  DISPATCHED: "Dispatched",
  DELIVERED: "Delivered",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

/** The normal path of an order, left to right. "Awaiting payment" is a hold, not a step. */
export const ORDER_FLOW: OrderStatus[] = ["CONFIRMED", "PROCESSING", "DISPATCHED", "DELIVERED", "COMPLETED"];

export const ORDER_STATUS_STYLES: Record<OrderStatus, string> = {
  CONFIRMED: "bg-emerald-300",
  PAYMENT_PENDING: "bg-amber-500",
  PROCESSING: "bg-emerald-500",
  DISPATCHED: "bg-emerald-600",
  DELIVERED: "bg-emerald-800",
  COMPLETED: "bg-emerald-900",
  CANCELLED: "bg-stone-300",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  UNPAID: "Unpaid",
  PARTIALLY_PAID: "Part paid",
  PAID: "Paid",
  REFUNDED: "Refunded",
};

export const PAYMENT_STATUS_STYLES: Record<PaymentStatus, string> = {
  UNPAID: "bg-amber-500",
  PARTIALLY_PAID: "bg-emerald-400",
  PAID: "bg-emerald-800",
  REFUNDED: "bg-stone-300",
};

export const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
  ADVANCE: "Advance",
  PARTIAL: "Part payment",
  FINAL: "Final payment",
  REFUND: "Refund",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  BANK_TRANSFER: "Bank transfer",
  UPI: "UPI",
  CASH: "Cash",
  CARD: "Card",
  CHEQUE: "Cheque",
  OTHER: "Other",
};

export const GST_RATES = [0, 5, 12, 18, 28];

export function options<T extends string>(labels: Record<T, string>) {
  return (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
}
