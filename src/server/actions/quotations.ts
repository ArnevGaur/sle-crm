"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { db, type Tx } from "@/lib/db";
import { AuthError, requireActionUser, type CurrentUser } from "@/lib/auth";
import { can, type Permission } from "@/lib/permissions";
import { nextCode } from "@/lib/codes";
import { formatMoneyExact } from "@/lib/money";
import { lineTotals, quoteTotals } from "@/lib/quote-math";
import { todayDbDate } from "@/lib/time";
import { formToObject, quotationItemSchema, quotationSchema, type FormState, type QuotationItemInput } from "@/lib/validation";
import type { QuotationStatus } from "@/generated/prisma/enums";
import { advanceEnquiryStage, touchCustomer } from "@/server/enquiry-stage";
import { getCompanySettings } from "@/server/settings";

type Result = { error?: string; ok?: boolean };

async function actor(permission: Permission): Promise<CurrentUser | Result> {
  try {
    return await requireActionUser(permission);
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
}
const isUser = (u: CurrentUser | Result): u is CurrentUser => "id" in u;

const EDITABLE: QuotationStatus[] = ["DRAFT", "PENDING_APPROVAL"];

function itemRows(items: QuotationItemInput[]) {
  return items.map((it, i) => ({
    productId: it.productId,
    description: it.description,
    quantity: it.quantity,
    unitPrice: it.unitPrice,
    discountAmount: it.discount,
    taxRatePct: it.taxRatePct,
    imageUrl: it.imageUrl,
    lineTotal: lineTotals({ quantity: it.quantity, unitPrice: it.unitPrice, discount: it.discount, taxRatePct: it.taxRatePct }).total,
    sortOrder: i,
  }));
}

function totalsFor(items: QuotationItemInput[], shipping: number) {
  const t = quoteTotals(
    items.map((i) => ({ quantity: i.quantity, unitPrice: i.unitPrice, discount: i.discount, taxRatePct: i.taxRatePct })),
    shipping,
  );
  return { subtotal: t.subtotal, discountTotal: t.discountTotal, taxTotal: t.taxTotal, shipping: t.shipping, grandTotal: t.grandTotal };
}

async function log(tx: Tx, q: { customerId: string; enquiryId: string | null }, summary: string, userId: string) {
  await tx.interaction.create({ data: { customerId: q.customerId, enquiryId: q.enquiryId, type: "SYSTEM", summary, userId } });
  await touchCustomer(tx, q.customerId, new Date());
}

// ── Create / edit ───────────────────────────────────────────────────────────

export async function saveQuotationAction(quoteId: string | null, _prev: FormState, formData: FormData): Promise<FormState> {
  const values = formToObject(formData);
  const user = await actor("quotation:edit");
  if (!isUser(user)) return { ...user, values };

  const parsed = quotationSchema.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) (fieldErrors[issue.path.join(".")] ??= []).push(issue.message);
    try {
      const rows = JSON.parse(values.items ?? "[]");
      if (Array.isArray(rows)) {
        rows.forEach((row, i) => {
          const r = quotationItemSchema.safeParse(row);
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
  if (!customer) return { error: "Customer not found.", values };
  if (data.enquiryId) {
    const e = await db.enquiry.findUnique({ where: { id: data.enquiryId }, select: { customerId: true } });
    if (e?.customerId !== data.customerId) return { error: "That enquiry belongs to a different customer.", fieldErrors: { enquiryId: ["Wrong customer"] }, values };
  }
  if (data.requirementSheetId) {
    const r = await db.requirementSheet.findUnique({ where: { id: data.requirementSheetId }, select: { customerId: true } });
    if (r?.customerId !== data.customerId) return { error: "That requirement sheet belongs to a different customer.", values };
  }
  // Only keep product links that exist.
  const productIds = [...new Set(items.map((i) => i.productId).filter((v): v is string => !!v))];
  const known = new Set((await db.product.findMany({ where: { id: { in: productIds } }, select: { id: true } })).map((p) => p.id));
  for (const it of items) if (it.productId && !known.has(it.productId)) it.productId = null;

  const fields = { ...data, issuedOn: data.issuedOn!, ...totalsFor(items, data.shipping) };

  if (quoteId) {
    const before = await db.quotation.findUnique({ where: { id: quoteId }, select: { status: true, code: true, customerId: true, enquiryId: true } });
    if (!before) return { error: "Quotation not found." };
    if (!EDITABLE.includes(before.status)) return { error: "Sent quotations can't be edited. Use “Revise” to make a new version.", values };
    await db.$transaction(async (tx) => {
      // Any edit withdraws a pending request or approval: the new content needs a fresh sign-off.
      const updated = await tx.quotation.updateMany({
        where: { id: quoteId, status: { in: EDITABLE } },
        data: { ...fields, status: "DRAFT", approvedById: null },
      });
      if (updated.count === 0) throw new Error("Quotation changed status while editing");
      await tx.quotationItem.deleteMany({ where: { quotationId: quoteId } });
      await tx.quotationItem.createMany({ data: itemRows(items).map((r) => ({ ...r, quotationId: quoteId })) });
      await log(tx, fields, `Quotation ${before.code} edited (${formatMoneyExact(fields.grandTotal, fields.currency)})`, user.id);
    });
    redirect(`/quotations/${quoteId}`);
  }

  const id = await db.$transaction(async (tx) => {
    const q = await tx.quotation.create({
      data: { ...fields, code: await nextCode(tx, "quotation"), createdById: user.id, items: { create: itemRows(items) } },
      select: { id: true, code: true },
    });
    await log(tx, fields, `Quotation ${q.code} drafted (${formatMoneyExact(fields.grandTotal, fields.currency)})`, user.id);
    await advanceEnquiryStage(tx, fields.enquiryId, "QUOTATION_PENDING", { userId: user.id, note: `Quotation ${q.code} drafted` });
    return q.id;
  });
  redirect(`/quotations/${id}`);
}

// ── Approval ────────────────────────────────────────────────────────────────

export async function submitForApprovalAction(quoteId: string): Promise<Result> {
  const user = await actor("quotation:edit");
  if (!isUser(user)) return user;
  const q = await db.quotation.findUnique({ where: { id: quoteId }, select: { code: true, customerId: true, enquiryId: true } });
  if (!q) return { error: "Quotation not found." };
  const done = await db.$transaction(async (tx) => {
    const r = await tx.quotation.updateMany({ where: { id: quoteId, status: "DRAFT", approvedById: null }, data: { status: "PENDING_APPROVAL" } });
    if (r.count) await log(tx, q, `Quotation ${q.code} sent for approval`, user.id);
    return r.count > 0;
  });
  if (!done) return { error: "Only an unapproved draft can be sent for approval." };
  refresh();
  return { ok: true };
}

export async function approveQuotationAction(quoteId: string): Promise<Result> {
  const user = await actor("quotation:approve");
  if (!isUser(user)) return user;
  const q = await db.quotation.findUnique({ where: { id: quoteId }, select: { code: true, customerId: true, enquiryId: true } });
  if (!q) return { error: "Quotation not found." };
  const done = await db.$transaction(async (tx) => {
    const r = await tx.quotation.updateMany({
      where: { id: quoteId, status: { in: ["PENDING_APPROVAL", "DRAFT"] } },
      data: { status: "DRAFT", approvedById: user.id },
    });
    if (r.count) await log(tx, q, `Quotation ${q.code} approved by ${user.name}`, user.id);
    return r.count > 0;
  });
  if (!done) return { error: "This quotation can no longer be approved." };
  refresh();
  return { ok: true };
}

export async function requestChangesAction(quoteId: string, reason: string): Promise<Result> {
  const user = await actor("quotation:approve");
  if (!isUser(user)) return user;
  const note = reason.trim().slice(0, 1000);
  if (!note) return { error: "Say what needs to change." };
  const q = await db.quotation.findUnique({ where: { id: quoteId }, select: { code: true, customerId: true, enquiryId: true } });
  if (!q) return { error: "Quotation not found." };
  const done = await db.$transaction(async (tx) => {
    const r = await tx.quotation.updateMany({ where: { id: quoteId, status: "PENDING_APPROVAL" }, data: { status: "DRAFT", approvedById: null } });
    if (r.count) await log(tx, q, `Changes requested on ${q.code} by ${user.name}: ${note}`, user.id);
    return r.count > 0;
  });
  if (!done) return { error: "This quotation isn't waiting for approval." };
  refresh();
  return { ok: true };
}

// ── Sending and customer response ───────────────────────────────────────────

/**
 * Marks the quotation as sent (staff share the PDF or link on WhatsApp/email).
 * Sales quotations need approval first; Management/Admin approve by sending.
 * Sending a revision retires the version it replaces.
 */
export async function markSentAction(quoteId: string): Promise<Result> {
  const user = await actor("quotation:edit");
  if (!isUser(user)) return user;
  const q = await db.quotation.findUnique({
    where: { id: quoteId },
    select: { code: true, status: true, approvedById: true, customerId: true, enquiryId: true, previousVersionId: true, shareToken: true },
  });
  if (!q) return { error: "Quotation not found." };
  if (q.status !== "DRAFT" && q.status !== "PENDING_APPROVAL") return { error: "This quotation has already been sent." };
  const approver = can(user.role, "quotation:approve");
  if (!q.approvedById && !approver) return { error: "This quotation needs approval from Management before it can be sent." };

  const now = new Date();
  const done = await db.$transaction(async (tx) => {
    const r = await tx.quotation.updateMany({
      where: { id: quoteId, status: { in: ["DRAFT", "PENDING_APPROVAL"] }, ...(approver ? {} : { approvedById: { not: null } }) },
      data: {
        status: "SENT",
        sentAt: now,
        approvedById: q.approvedById ?? user.id,
        shareToken: q.shareToken ?? randomBytes(18).toString("base64url"),
      },
    });
    if (!r.count) return false;
    if (q.previousVersionId) {
      await tx.quotation.updateMany({ where: { id: q.previousVersionId, status: { not: "REVISED" } }, data: { status: "REVISED" } });
    }
    await log(tx, q, `Quotation ${q.code} sent to customer`, user.id);
    await advanceEnquiryStage(tx, q.enquiryId, "QUOTATION_SENT", { userId: user.id, note: `Quotation ${q.code} sent`, at: now });
    return true;
  });
  if (!done) return { error: "This quotation changed in the meantime. Reload and try again." };
  refresh();
  return { ok: true };
}

export async function recordResponseAction(quoteId: string, response: "ACCEPTED" | "REJECTED", note: string): Promise<Result> {
  const user = await actor("quotation:edit");
  if (!isUser(user)) return user;
  const reason = note.trim().slice(0, 1000);
  const q = await db.quotation.findUnique({ where: { id: quoteId }, select: { code: true, customerId: true, enquiryId: true } });
  if (!q) return { error: "Quotation not found." };
  const done = await db.$transaction(async (tx) => {
    const r = await tx.quotation.updateMany({ where: { id: quoteId, status: { in: ["SENT", "VIEWED"] } }, data: { status: response, respondedAt: new Date() } });
    if (!r.count) return false;
    const word = response === "ACCEPTED" ? "accepted" : "rejected";
    await log(tx, q, `Customer ${word} quotation ${q.code}${reason ? `: ${reason}` : ""}`, user.id);
    if (response === "ACCEPTED") await advanceEnquiryStage(tx, q.enquiryId, "NEGOTIATION", { userId: user.id, note: `Quotation ${q.code} accepted` });
    return true;
  });
  if (!done) return { error: "Only a sent quotation can be marked accepted or rejected." };
  refresh();
  return { ok: true };
}

/** Undo an accidental Accepted/Rejected click. */
export async function reopenQuotationAction(quoteId: string): Promise<Result> {
  const user = await actor("quotation:edit");
  if (!isUser(user)) return user;
  const q = await db.quotation.findUnique({ where: { id: quoteId }, select: { code: true, customerId: true, enquiryId: true, viewedAt: true, order: { select: { id: true } } } });
  if (!q) return { error: "Quotation not found." };
  if (q.order) return { error: "An order has been created from this quotation." };
  const done = await db.$transaction(async (tx) => {
    const r = await tx.quotation.updateMany({
      where: { id: quoteId, status: { in: ["ACCEPTED", "REJECTED"] } },
      data: { status: q.viewedAt ? "VIEWED" : "SENT", respondedAt: null },
    });
    if (r.count) await log(tx, q, `Response on quotation ${q.code} cleared`, user.id);
    return r.count > 0;
  });
  if (!done) return { error: "Nothing to undo." };
  refresh();
  return { ok: true };
}

// ── Revisions and deletion ───────────────────────────────────────────────────

/** Copies a sent quotation into a new draft version (QTN-00001-R2). */
export async function reviseQuotationAction(quoteId: string): Promise<Result> {
  const user = await actor("quotation:edit");
  if (!isUser(user)) return user;
  const q = await db.quotation.findUnique({ where: { id: quoteId }, include: { items: { orderBy: { sortOrder: "asc" } }, nextVersion: { select: { id: true } }, order: { select: { id: true } } } });
  if (!q) return { error: "Quotation not found." };
  if (q.nextVersion) redirect(`/quotations/${q.nextVersion.id}`);
  if (EDITABLE.includes(q.status)) return { error: "Drafts can be edited directly." };
  if (q.status === "REVISED") return { error: "This version has already been replaced." };
  if (q.order) return { error: "An order has been created from this quotation, so it can't be revised." };

  const settings = await getCompanySettings();
  const issuedOn = todayDbDate();
  const validUntil = new Date(issuedOn.getTime() + settings.validityDays * 86_400_000);
  const base = q.code.replace(/-R\d+$/, "");
  const version = q.version + 1;

  const id = await db.$transaction(async (tx) => {
    const created = await tx.quotation.create({
      data: {
        code: `${base}-R${version}`,
        version,
        previousVersionId: q.id,
        customerId: q.customerId,
        enquiryId: q.enquiryId,
        requirementSheetId: q.requirementSheetId,
        currency: q.currency,
        issuedOn,
        validUntil,
        subtotal: q.subtotal,
        discountTotal: q.discountTotal,
        taxTotal: q.taxTotal,
        shipping: q.shipping,
        grandTotal: q.grandTotal,
        terms: q.terms,
        notes: q.notes,
        createdById: user.id,
        items: {
          create: q.items.map((i) => ({
            productId: i.productId,
            description: i.description,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            discountAmount: i.discountAmount,
            taxRatePct: i.taxRatePct,
            lineTotal: i.lineTotal,
            imageUrl: i.imageUrl,
            sortOrder: i.sortOrder,
          })),
        },
      },
      select: { id: true, code: true },
    });
    await log(tx, q, `Quotation ${q.code} revised as ${created.code} (draft)`, user.id);
    return created.id;
  });
  redirect(`/quotations/${id}/edit`);
}

export async function deleteQuotationAction(quoteId: string): Promise<Result> {
  const user = await actor("quotation:edit");
  if (!isUser(user)) return user;
  const q = await db.quotation.findUnique({ where: { id: quoteId }, select: { code: true, status: true, sentAt: true, customerId: true, enquiryId: true, previousVersionId: true } });
  if (!q) return { error: "Quotation not found." };
  if (!EDITABLE.includes(q.status) || q.sentAt) return { error: "Only drafts that were never sent can be deleted." };
  await db.$transaction(async (tx) => {
    await tx.quotation.delete({ where: { id: quoteId } });
    await log(tx, q, `Draft quotation ${q.code} deleted`, user.id);
  });
  redirect(q.previousVersionId ? `/quotations/${q.previousVersionId}` : "/quotations");
}
