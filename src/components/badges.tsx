import type { CampaignStatus, EnquiryStage, OrderStatus, PaymentStatus, Priority, QuotationStatus, RecipientStatus } from "@/generated/prisma/enums";
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_STYLES,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUS_STYLES,
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  QUOTATION_STATUS_LABELS,
  QUOTATION_STATUS_STYLES,
  STAGE_LABELS,
  STAGE_STYLES,
} from "@/lib/labels";
import { Badge } from "@/components/ui";

const muted = "bg-white text-stone-500 ring-stone-900/10";
const done = "bg-emerald-50 text-emerald-900 ring-emerald-900/15";

export function StageBadge({ stage }: { stage: EnquiryStage }) {
  return (
    <Badge dot={STAGE_STYLES[stage]} className={stage === "LOST" ? muted : stage === "CONVERTED" ? done : undefined}>
      {STAGE_LABELS[stage]}
    </Badge>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <Badge dot={PRIORITY_STYLES[priority]}>{PRIORITY_LABELS[priority]}</Badge>;
}

/** "Approved" is a draft that a manager has signed off, ready to send. */
export function QuotationStatusBadge({ status, approved }: { status: QuotationStatus; approved?: boolean }) {
  if (status === "DRAFT" && approved) return <Badge dot="bg-emerald-500">Approved</Badge>;
  return (
    <Badge dot={QUOTATION_STATUS_STYLES[status]} className={status === "REVISED" ? muted : status === "ACCEPTED" ? done : undefined}>
      {QUOTATION_STATUS_LABELS[status]}
    </Badge>
  );
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge dot={ORDER_STATUS_STYLES[status]} className={status === "CANCELLED" ? muted : status === "COMPLETED" ? done : undefined}>
      {ORDER_STATUS_LABELS[status]}
    </Badge>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <Badge dot={PAYMENT_STATUS_STYLES[status]} className={status === "REFUNDED" ? muted : status === "PAID" ? done : undefined}>
      {PAYMENT_STATUS_LABELS[status]}
    </Badge>
  );
}

const CAMPAIGN_STATUS: Record<CampaignStatus, { label: string; dot: string }> = {
  DRAFT: { label: "Draft", dot: "bg-stone-400" },
  SENDING: { label: "Sending", dot: "bg-emerald-400" },
  SENT: { label: "Sent", dot: "bg-emerald-600" },
};

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  const s = CAMPAIGN_STATUS[status];
  return <Badge dot={s.dot} className={status === "SENT" ? done : undefined}>{s.label}</Badge>;
}

const RECIPIENT_STATUS: Record<RecipientStatus, { label: string; dot: string }> = {
  PENDING: { label: "To send", dot: "bg-stone-400" },
  SENT: { label: "Sent", dot: "bg-emerald-600" },
  FAILED: { label: "Failed", dot: "bg-red-600" },
  SKIPPED: { label: "Skipped", dot: "bg-stone-300" },
};

export function RecipientStatusBadge({ status }: { status: RecipientStatus }) {
  const s = RECIPIENT_STATUS[status];
  return <Badge dot={s.dot} className={status === "SKIPPED" ? muted : undefined}>{s.label}</Badge>;
}
