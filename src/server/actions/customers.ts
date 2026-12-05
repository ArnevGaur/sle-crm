"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { AuthError, requireActionUser } from "@/lib/auth";
import { nextCode } from "@/lib/codes";
import {
  customerSchema,
  formToObject,
  interactionSchema,
  invalid,
  normalizePhone,
  type FormState,
} from "@/lib/validation";

function authFailure(e: unknown, values?: Record<string, string>): FormState {
  if (e instanceof AuthError) return { error: e.message, values };
  throw e;
}

/** Returns the existing customer that already uses this phone number, if any. */
async function findPhoneDuplicate(phone: string, excludeId?: string) {
  return db.customer.findFirst({
    where: { phoneNormalized: normalizePhone(phone), ...(excludeId ? { NOT: { id: excludeId } } : {}) },
    select: { id: true, code: true, name: true },
  });
}

export async function createCustomerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formToObject(formData);
  let user;
  try {
    user = await requireActionUser("customer:edit");
  } catch (e) {
    return authFailure(e, values);
  }

  const parsed = customerSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  const data = parsed.data;

  if (values.allowDuplicate !== "1") {
    const dup = await findPhoneDuplicate(data.phone);
    if (dup) {
      return {
        error: `${dup.name} (${dup.code}) already uses this phone number. Open that record instead, or tick "Create anyway" if this really is a different customer.`,
        fieldErrors: { phone: ["Phone number already on file"] },
        values: { ...values, duplicateId: dup.id },
      };
    }
  }

  const customer = await db.$transaction(async (tx) => {
    const code = await nextCode(tx, "customer");
    const created = await tx.customer.create({
      data: { ...data, code, phoneNormalized: normalizePhone(data.phone), createdById: user.id },
    });
    await tx.interaction.create({
      data: { customerId: created.id, type: "SYSTEM", summary: "Customer record created", userId: user.id },
    });
    return created;
  });

  redirect(`/customers/${customer.id}`);
}

export async function updateCustomerAction(
  customerId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formToObject(formData);
  try {
    await requireActionUser("customer:edit");
  } catch (e) {
    return authFailure(e, values);
  }

  const parsed = customerSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  const data = parsed.data;

  if (values.allowDuplicate !== "1") {
    const dup = await findPhoneDuplicate(data.phone, customerId);
    if (dup) {
      return {
        error: `${dup.name} (${dup.code}) already uses this phone number. Tick "Save anyway" if this is intended.`,
        fieldErrors: { phone: ["Phone number already on file"] },
        values: { ...values, duplicateId: dup.id },
      };
    }
  }

  await db.customer.update({
    where: { id: customerId },
    data: { ...data, phoneNormalized: normalizePhone(data.phone) },
  });
  redirect(`/customers/${customerId}`);
}

export async function logInteractionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formToObject(formData);
  let user;
  try {
    user = await requireActionUser("interaction:log");
  } catch (e) {
    return authFailure(e, values);
  }

  const parsed = interactionSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  const { customerId, enquiryId, type, summary } = parsed.data;
  const occurredAt = parsed.data.occurredAt ?? new Date();

  if (enquiryId) {
    const enquiry = await db.enquiry.findUnique({ where: { id: enquiryId }, select: { customerId: true } });
    if (!enquiry || enquiry.customerId !== customerId) return { error: "That enquiry doesn't belong to this customer.", values };
  }

  await db.$transaction(async (tx) => {
    await tx.interaction.create({
      data: { customerId, enquiryId, type, summary, occurredAt, userId: user.id },
    });
    // Only move lastInteractionAt forward (back-dated entries shouldn't rewind it).
    await tx.customer.updateMany({
      where: { id: customerId, OR: [{ lastInteractionAt: null }, { lastInteractionAt: { lt: occurredAt } }] },
      data: { lastInteractionAt: occurredAt },
    });
  });

  refresh();
  return { ok: true, message: "Interaction logged." };
}
