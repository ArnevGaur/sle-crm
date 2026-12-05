"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { db, type Tx } from "@/lib/db";
import { AuthError, requireActionUser, type CurrentUser } from "@/lib/auth";
import { nextCode } from "@/lib/codes";
import { STAGE_LABELS } from "@/lib/labels";
import type { EnquiryStage } from "@/generated/prisma/enums";
import {
  customerSchema,
  enquirySchema,
  formToObject,
  invalid,
  normalizePhone,
  stageChangeSchema,
  type FormState,
} from "@/lib/validation";

const CLOSED: EnquiryStage[] = ["CONVERTED", "LOST"];

function authFailure(e: unknown, values?: Record<string, string>): FormState {
  if (e instanceof AuthError) return { error: e.message, values };
  throw e;
}

async function assertAssignable(assignedToId: string | null) {
  if (!assignedToId) return true;
  const u = await db.user.findUnique({ where: { id: assignedToId }, select: { active: true } });
  return !!u?.active;
}

async function touchCustomer(tx: Tx, customerId: string, at: Date) {
  await tx.customer.updateMany({
    where: { id: customerId, OR: [{ lastInteractionAt: null }, { lastInteractionAt: { lt: at } }] },
    data: { lastInteractionAt: at },
  });
}

export async function createEnquiryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formToObject(formData);
  let user: CurrentUser;
  try {
    user = await requireActionUser("enquiry:edit");
  } catch (e) {
    return authFailure(e, values);
  }

  const enquiryParsed = enquirySchema.safeParse(values);
  const mode = values.customerMode === "new" ? "new" : "existing";

  // A new customer inherits the enquiry's source as "how they found us".
  const customerParsed =
    mode === "new" ? customerSchema.safeParse({ ...values, source: values.source }) : null;

  if (!enquiryParsed.success || (customerParsed && !customerParsed.success)) {
    const fieldErrors = {
      ...(enquiryParsed.success ? {} : invalid(enquiryParsed.error, values).fieldErrors),
      ...(customerParsed && !customerParsed.success ? invalid(customerParsed.error, values).fieldErrors : {}),
    };
    return { error: "Please fix the highlighted fields.", fieldErrors, values };
  }
  const data = enquiryParsed.data;

  if (mode === "existing" && !values.customerId) {
    return { error: "Choose a customer, or switch to “New customer”.", fieldErrors: { customerId: ["Required"] }, values };
  }
  if (!(await assertAssignable(data.assignedToId))) {
    return { error: "That team member is not active.", fieldErrors: { assignedToId: ["Not active"] }, values };
  }

  if (customerParsed?.success && values.allowDuplicate !== "1") {
    const dup = await db.customer.findFirst({
      where: { phoneNormalized: normalizePhone(customerParsed.data.phone) },
      select: { id: true, code: true, name: true },
    });
    if (dup) {
      return {
        error: `${dup.name} (${dup.code}) already uses this phone number. Switch to “Existing customer” and pick them, or tick "Create anyway".`,
        fieldErrors: { phone: ["Phone number already on file"] },
        values,
      };
    }
  }

  const receivedAt = data.receivedAt ?? new Date();

  const enquiry = await db.$transaction(async (tx) => {
    let customerId = values.customerId;
    if (customerParsed?.success) {
      const c = customerParsed.data;
      const customer = await tx.customer.create({
        data: {
          ...c,
          code: await nextCode(tx, "customer"),
          phoneNormalized: normalizePhone(c.phone),
          createdById: user.id,
        },
      });
      customerId = customer.id;
      await tx.interaction.create({
        data: { customerId, type: "SYSTEM", summary: "Customer record created", userId: user.id },
      });
    } else {
      const exists = await tx.customer.findUnique({ where: { id: customerId }, select: { id: true } });
      if (!exists) throw new Error("Customer not found");
    }

    const created = await tx.enquiry.create({
      data: {
        ...data,
        receivedAt,
        code: await nextCode(tx, "enquiry"),
        customerId,
        stage: "NEW",
        createdById: user.id,
      },
    });
    await tx.enquiryStageChange.create({
      data: { enquiryId: created.id, fromStage: null, toStage: "NEW", changedById: user.id },
    });
    await tx.interaction.create({
      data: {
        customerId,
        enquiryId: created.id,
        type: "SYSTEM",
        summary: `Enquiry ${created.code} received: ${created.productInterest}`,
        occurredAt: receivedAt,
        userId: user.id,
      },
    });
    await tx.customer.updateMany({
      where: { id: customerId, OR: [{ firstEnquiryAt: null }, { firstEnquiryAt: { gt: receivedAt } }] },
      data: { firstEnquiryAt: receivedAt },
    });
    await touchCustomer(tx, customerId, receivedAt);
    return created;
  });

  redirect(`/enquiries/${enquiry.id}`);
}

export async function updateEnquiryAction(enquiryId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const values = formToObject(formData);
  let user: CurrentUser;
  try {
    user = await requireActionUser("enquiry:edit");
  } catch (e) {
    return authFailure(e, values);
  }

  const parsed = enquirySchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  const data = parsed.data;

  const before = await db.enquiry.findUnique({
    where: { id: enquiryId },
    select: { customerId: true, assignedToId: true, receivedAt: true },
  });
  if (!before) return { error: "Enquiry not found." };
  // Only validate when the assignee changes, so an enquiry owned by someone who has
  // since been deactivated can still be edited without being force-reassigned.
  if (before.assignedToId !== data.assignedToId && !(await assertAssignable(data.assignedToId))) {
    return { error: "That team member is not active.", fieldErrors: { assignedToId: ["Not active"] }, values };
  }

  await db.$transaction(async (tx) => {
    await tx.enquiry.update({
      where: { id: enquiryId },
      data: { ...data, receivedAt: data.receivedAt ?? before.receivedAt },
    });
    if (before.assignedToId !== data.assignedToId) {
      const assignee = data.assignedToId
        ? await tx.user.findUnique({ where: { id: data.assignedToId }, select: { name: true } })
        : null;
      await tx.interaction.create({
        data: {
          customerId: before.customerId,
          enquiryId,
          type: "SYSTEM",
          summary: assignee ? `Enquiry assigned to ${assignee.name}` : "Enquiry unassigned",
          userId: user.id,
        },
      });
    }
  });

  redirect(`/enquiries/${enquiryId}`);
}

async function applyStageChange(
  user: CurrentUser,
  enquiryId: string,
  stage: EnquiryStage,
  note: string | null,
  lostReason: string | null,
): Promise<string | null> {
  const enquiry = await db.enquiry.findUnique({
    where: { id: enquiryId },
    select: { stage: true, customerId: true, code: true },
  });
  if (!enquiry) return "Enquiry not found.";
  if (enquiry.stage === stage) return null;
  if (stage === "LOST" && !lostReason) return "Give a reason when marking an enquiry as lost.";

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.enquiry.update({
      where: { id: enquiryId },
      data: {
        stage,
        closedAt: CLOSED.includes(stage) ? now : null,
        lostReason: stage === "LOST" ? lostReason : null,
      },
    });
    await tx.enquiryStageChange.create({
      data: { enquiryId, fromStage: enquiry.stage, toStage: stage, note: stage === "LOST" ? lostReason : note, changedById: user.id },
    });
    const detail = stage === "LOST" ? ` (reason: ${lostReason})` : note ? ` — ${note}` : "";
    await tx.interaction.create({
      data: {
        customerId: enquiry.customerId,
        enquiryId,
        type: "SYSTEM",
        summary: `${enquiry.code} moved from ${STAGE_LABELS[enquiry.stage]} to ${STAGE_LABELS[stage]}${detail}`,
        occurredAt: now,
        userId: user.id,
      },
    });
    await touchCustomer(tx, enquiry.customerId, now);
  });
  return null;
}

/** Stage change from the enquiry detail page (supports a note / lost reason). */
export async function changeStageAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formToObject(formData);
  let user: CurrentUser;
  try {
    user = await requireActionUser("enquiry:edit");
  } catch (e) {
    return authFailure(e, values);
  }
  const parsed = stageChangeSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  const { enquiryId, stage, note, lostReason } = parsed.data;
  const error = await applyStageChange(user, enquiryId, stage, note, lostReason);
  if (error) return { error, values };
  refresh();
  return { ok: true, message: `Moved to ${STAGE_LABELS[stage]}.` };
}

/** Stage change from the pipeline board (drag and drop). */
export async function moveEnquiryAction(
  enquiryId: string,
  stage: EnquiryStage,
  lostReason?: string,
): Promise<{ error?: string }> {
  let user: CurrentUser;
  try {
    user = await requireActionUser("enquiry:edit");
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
  const parsed = stageChangeSchema.safeParse({ enquiryId, stage, lostReason: lostReason ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid stage change" };
  const error = await applyStageChange(user, enquiryId, parsed.data.stage, null, parsed.data.lostReason);
  if (error) return { error };
  refresh();
  return {};
}
