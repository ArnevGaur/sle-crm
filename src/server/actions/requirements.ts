"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { db, type Tx } from "@/lib/db";
import { AuthError, requireActionUser, type CurrentUser } from "@/lib/auth";
import { nextCode } from "@/lib/codes";
import { deleteFiles } from "@/lib/storage";
import { formToObject, requirementItemSchema, requirementSchema, type FormState } from "@/lib/validation";
import { advanceEnquiryStage, touchCustomer } from "@/server/enquiry-stage";

export type RequirementSaveResult = FormState & { id?: string };

/** Link typed product names to catalogue products (case-insensitive exact match). */
async function linkProducts(tx: Tx, names: string[]) {
  const unique = [...new Set(names.map((n) => n.toLowerCase()))];
  if (unique.length === 0) return new Map<string, { id: string; category: string | null }>();
  const products = await tx.product.findMany({
    where: { OR: unique.map((n) => ({ name: { equals: n, mode: "insensitive" as const } })) },
    select: { id: true, name: true, category: true },
  });
  return new Map(products.map((p) => [p.name.toLowerCase(), { id: p.id, category: p.category }]));
}

/**
 * Create (sheetId = null) or update a requirement sheet. Returns the id rather
 * than redirecting, so the browser can upload any attached photos/files first.
 */
export async function saveRequirementAction(sheetId: string | null, formData: FormData): Promise<RequirementSaveResult> {
  const values = formToObject(formData);
  let user: CurrentUser;
  try {
    user = await requireActionUser("requirement:edit");
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message, values };
    throw e;
  }

  const parsed = requirementSchema.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".");
      (fieldErrors[key] ??= []).push(issue.message);
    }
    // Per-row messages so the form can highlight the exact cell.
    try {
      const rows = JSON.parse(values.items ?? "[]");
      if (Array.isArray(rows)) {
        rows.forEach((row, i) => {
          const r = requirementItemSchema.safeParse(row);
          if (!r.success) for (const issue of r.error.issues) (fieldErrors[`items.${i}.${issue.path.join(".")}`] ??= []).push(issue.message);
        });
      }
    } catch {
      /* reported above */
    }
    return { error: "Please fix the highlighted fields.", fieldErrors, values };
  }
  const { items, ...data } = parsed.data;

  const customer = await db.customer.findUnique({ where: { id: data.customerId }, select: { id: true } });
  if (!customer) return { error: "Customer not found.", fieldErrors: { customerId: ["Not found"] }, values };
  if (data.enquiryId) {
    const enq = await db.enquiry.findUnique({ where: { id: data.enquiryId }, select: { customerId: true } });
    if (!enq || enq.customerId !== data.customerId) {
      return { error: "That enquiry belongs to a different customer.", fieldErrors: { enquiryId: ["Wrong customer"] }, values };
    }
  }

  let before: { enquiryId: string | null; customerId: string; code: string } | null = null;
  if (sheetId) {
    before = await db.requirementSheet.findUnique({ where: { id: sheetId }, select: { enquiryId: true, customerId: true, code: true } });
    if (!before) return { error: "Requirement sheet not found." };
    if (before.customerId !== data.customerId) {
      const quoted = await db.quotation.count({ where: { requirementSheetId: sheetId } });
      if (quoted) return { error: "This sheet already has quotations, so its customer can't be changed.", values };
    }
  }

  const now = new Date();
  const id = await db.$transaction(async (tx) => {
    const linked = await linkProducts(tx, items.map((i) => i.productName));
    const itemRows = items.map((item, i) => {
      const product = linked.get(item.productName.toLowerCase());
      return {
        ...item,
        productId: product?.id ?? null,
        productCategory: item.productCategory ?? product?.category ?? null,
        sortOrder: i,
      };
    });

    let sheet: { id: string; code: string };
    if (sheetId && before) {
      sheet = await tx.requirementSheet.update({ where: { id: sheetId }, data, select: { id: true, code: true } });
      await tx.requirementItem.deleteMany({ where: { requirementSheetId: sheetId } });
      await tx.requirementItem.createMany({ data: itemRows.map((r) => ({ ...r, requirementSheetId: sheetId })) });
      await tx.interaction.create({
        data: {
          customerId: data.customerId,
          enquiryId: data.enquiryId,
          type: "SYSTEM",
          summary: `Requirement sheet ${sheet.code} updated`,
          userId: user.id,
        },
      });
    } else {
      sheet = await tx.requirementSheet.create({
        data: {
          ...data,
          code: await nextCode(tx, "requirement"),
          createdById: user.id,
          items: { create: itemRows },
        },
        select: { id: true, code: true },
      });
      const summary = items.length === 1 ? items[0].productName : `${items.length} products`;
      await tx.interaction.create({
        data: {
          customerId: data.customerId,
          enquiryId: data.enquiryId,
          type: "SYSTEM",
          summary: `Requirement sheet ${sheet.code} added: ${summary}`,
          userId: user.id,
        },
      });
    }

    if (data.enquiryId && data.enquiryId !== before?.enquiryId) {
      await advanceEnquiryStage(tx, data.enquiryId, "REQUIREMENT_RECEIVED", { userId: user.id, note: `Requirement sheet ${sheet.code}`, at: now });
    }
    await touchCustomer(tx, data.customerId, now);
    return sheet.id;
  });

  return { ok: true, id };
}

export async function deleteRequirementAction(sheetId: string): Promise<{ error?: string }> {
  let user: CurrentUser;
  try {
    user = await requireActionUser("requirement:edit");
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
  const sheet = await db.requirementSheet.findUnique({
    where: { id: sheetId },
    select: { code: true, customerId: true, enquiryId: true, attachments: { select: { storageKey: true } }, _count: { select: { quotations: true } } },
  });
  if (!sheet) return { error: "Requirement sheet not found." };
  if (sheet._count.quotations > 0) return { error: "This sheet has quotations, so it can't be deleted." };

  await db.$transaction(async (tx) => {
    await tx.requirementSheet.delete({ where: { id: sheetId } });
    await tx.interaction.create({
      data: { customerId: sheet.customerId, enquiryId: sheet.enquiryId, type: "SYSTEM", summary: `Requirement sheet ${sheet.code} deleted`, userId: user.id },
    });
  });
  await deleteFiles(sheet.attachments.map((a) => a.storageKey)).catch((e) => console.error("[requirements] file cleanup failed", e));
  redirect(sheet.enquiryId ? `/enquiries/${sheet.enquiryId}` : `/customers/${sheet.customerId}`);
}

export async function deleteAttachmentAction(attachmentId: string): Promise<{ error?: string }> {
  try {
    await requireActionUser("requirement:edit");
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
  const att = await db.attachment.findUnique({ where: { id: attachmentId }, select: { storageKey: true } });
  if (!att) return {};
  await db.attachment.delete({ where: { id: attachmentId } });
  await deleteFiles([att.storageKey]).catch((e) => console.error("[requirements] file cleanup failed", e));
  refresh();
  return {};
}
