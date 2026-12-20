import "server-only";
import type { Tx } from "@/lib/db";
import type { EnquiryStage } from "@/generated/prisma/enums";
import { STAGES, STAGE_LABELS } from "@/lib/labels";

const CLOSED: EnquiryStage[] = ["CONVERTED", "LOST"];

/**
 * Moves an enquiry to a new stage inside the caller's transaction: updates the
 * enquiry, records the stage change and logs it on the customer's timeline.
 * Returns false (and does nothing) when the enquiry is already at that stage.
 */
export async function setEnquiryStage(
  tx: Tx,
  enquiry: { id: string; code: string; stage: EnquiryStage; customerId: string },
  stage: EnquiryStage,
  opts: { userId: string | null; note?: string | null; lostReason?: string | null; at?: Date },
): Promise<boolean> {
  if (enquiry.stage === stage) return false;
  const at = opts.at ?? new Date();
  const lostReason = stage === "LOST" ? (opts.lostReason ?? null) : null;
  await tx.enquiry.update({
    where: { id: enquiry.id },
    data: { stage, closedAt: CLOSED.includes(stage) ? at : null, lostReason },
  });
  await tx.enquiryStageChange.create({
    data: {
      enquiryId: enquiry.id,
      fromStage: enquiry.stage,
      toStage: stage,
      note: stage === "LOST" ? lostReason : (opts.note ?? null),
      changedById: opts.userId,
      changedAt: at,
    },
  });
  const detail = stage === "LOST" ? ` (reason: ${lostReason})` : opts.note ? ` — ${opts.note}` : "";
  await tx.interaction.create({
    data: {
      customerId: enquiry.customerId,
      enquiryId: enquiry.id,
      type: "SYSTEM",
      summary: `${enquiry.code} moved from ${STAGE_LABELS[enquiry.stage]} to ${STAGE_LABELS[stage]}${detail}`,
      occurredAt: at,
      userId: opts.userId,
    },
  });
  return true;
}

/**
 * Automatic progress: move an open enquiry forward to `stage`, but never
 * backwards and never out of Converted/Lost. Used when a requirement sheet,
 * quotation or order is created so the pipeline keeps itself up to date.
 */
export async function advanceEnquiryStage(
  tx: Tx,
  enquiryId: string | null | undefined,
  stage: EnquiryStage,
  opts: { userId: string | null; note?: string; at?: Date },
): Promise<void> {
  if (!enquiryId) return;
  const enquiry = await tx.enquiry.findUnique({
    where: { id: enquiryId },
    select: { id: true, code: true, stage: true, customerId: true },
  });
  if (!enquiry) return;
  if (CLOSED.includes(enquiry.stage)) return;
  if (STAGES.indexOf(enquiry.stage) >= STAGES.indexOf(stage)) return;
  await setEnquiryStage(tx, enquiry, stage, opts);
}

export async function touchCustomer(tx: Tx, customerId: string, at: Date) {
  await tx.customer.updateMany({
    where: { id: customerId, OR: [{ lastInteractionAt: null }, { lastInteractionAt: { lt: at } }] },
    data: { lastInteractionAt: at },
  });
}
