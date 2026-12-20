"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { db, type Tx } from "@/lib/db";
import { AuthError, requireActionUser, type CurrentUser } from "@/lib/auth";
import { can, type Permission } from "@/lib/permissions";
import { nextCode } from "@/lib/codes";
import { formatMoneyExact } from "@/lib/money";
import { summarisePayments } from "@/lib/order-math";
import { todayDbDate } from "@/lib/time";
import { ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS, PAYMENT_TYPE_LABELS } from "@/lib/labels";
import { formToObject, invalid, orderCreateSchema, orderDetailsSchema, orderStatusSchema, paymentSchema, type FormState } from "@/lib/validation";
import type { OrderStatus } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { setEnquiryStage, touchCustomer } from "@/server/enquiry-stage";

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

async function log(tx: Tx, o: { customerId: string; enquiryId: string | null }, summary: string, userId: string) {
  await tx.interaction.create({ data: { customerId: o.customerId, enquiryId: o.enquiryId, type: "SYSTEM", summary, userId } });
  await touchCustomer(tx, o.customerId, new Date());
}

/**
 * Recomputes amountPaid / paymentStatus from the payment rows and keeps the
 * order status in step: a delivered order that is fully paid is Completed, and
 * a Completed order that stops being fully paid (refund, deleted payment) drops
 * back to Delivered.
 */
async function settle(tx: Tx, orderId: string) {
  const o = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { orderValue: true, status: true, payments: { select: { type: true, amount: true } } },
  });
  const s = summarisePayments(o.orderValue, o.payments);
  let status: OrderStatus = o.status;
  if (o.status === "DELIVERED" && s.status === "PAID") status = "COMPLETED";
  else if (o.status === "COMPLETED" && s.status !== "PAID") status = "DELIVERED";
  else if (o.status === "PAYMENT_PENDING" && s.status === "PAID") status = "CONFIRMED";
  await tx.order.update({ where: { id: orderId }, data: { amountPaid: s.net, paymentStatus: s.status, status } });
  return { summary: s, status };
}

function fieldErrorsFrom(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const out: Record<string, string[]> = {};
  for (const i of error.issues) (out[i.path.join(".")] ??= []).push(i.message);
  return out;
}

// ── Create from an accepted quotation ───────────────────────────────────────

export async function createOrderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formToObject(formData);
  const user = await actor("order:edit");
  if (!isUser(user)) return { ...user, values };
  const parsed = orderCreateSchema.safeParse(values);
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error), values };
  const f = parsed.data;
  if (f.advanceAmount && !can(user.role, "payment:record")) return { error: "Only Accounts or Management can record payments.", values };

  const q = await db.quotation.findUnique({
    where: { id: f.quotationId },
    include: { items: { orderBy: { sortOrder: "asc" } }, order: { select: { id: true } } },
  });
  if (!q) return { error: "Quotation not found.", values };
  if (q.order) redirect(`/orders/${q.order.id}`);
  if (q.status !== "ACCEPTED") return { error: "Only an accepted quotation can become an order. Mark it as accepted first.", values };
  if (f.advanceAmount && f.advanceAmount > Number(q.grandTotal) + 0.001)
    return { error: "Please fix the highlighted fields.", fieldErrors: { advanceAmount: ["More than the order value"] }, values };

  let id: string;
  try {
    id = await db.$transaction(async (tx) => {
      const code = await nextCode(tx, "order");
      const order = await tx.order.create({
        data: {
          code,
          customerId: q.customerId,
          quotationId: q.id,
          enquiryId: q.enquiryId,
          orderedOn: f.orderedOn!,
          currency: q.currency,
          orderValue: q.grandTotal,
          shipping: q.shipping,
          expectedDeliveryOn: f.expectedDeliveryOn,
          deliveryAddress: f.deliveryAddress,
          notes: f.notes,
          createdById: user.id,
          items: {
            create: q.items.map((it, i) => ({
              productId: it.productId,
              description: it.description,
              quantity: it.quantity,
              unitPrice: it.unitPrice,
              discountAmount: it.discountAmount,
              taxRatePct: it.taxRatePct,
              lineTotal: it.lineTotal,
              sortOrder: i,
            })),
          },
        },
        select: { id: true, code: true },
      });
      const ref = { customerId: q.customerId, enquiryId: q.enquiryId };
      await log(tx, ref, `Order ${order.code} created from quotation ${q.code} (${formatMoneyExact(q.grandTotal, q.currency)})`, user.id);

      if (q.enquiryId) {
        const enquiry = await tx.enquiry.findUnique({ where: { id: q.enquiryId }, select: { id: true, code: true, stage: true, customerId: true } });
        if (enquiry && enquiry.stage !== "CONVERTED")
          await setEnquiryStage(tx, enquiry, "CONVERTED", { userId: user.id, note: `Order ${order.code}` });
      }

      if (f.advanceAmount) {
        await tx.payment.create({
          data: {
            orderId: order.id,
            type: "ADVANCE",
            method: f.advanceMethod!,
            amount: f.advanceAmount,
            paidOn: f.advancePaidOn ?? f.orderedOn!,
            reference: f.advanceReference,
            recordedById: user.id,
          },
        });
        await log(tx, ref, `Advance of ${formatMoneyExact(f.advanceAmount, q.currency)} received for ${order.code} (${PAYMENT_METHOD_LABELS[f.advanceMethod!]})`, user.id);
        await settle(tx, order.id);
      }
      return order.id;
    });
  } catch (e) {
    // Two people converting the same quotation at once: quotationId is unique.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const existing = await db.order.findUnique({ where: { quotationId: q.id }, select: { id: true } });
      if (existing) redirect(`/orders/${existing.id}`);
    }
    throw e;
  }
  redirect(`/orders/${id}`);
}

// ── Status ──────────────────────────────────────────────────────────────────

export async function setOrderStatusAction(orderId: string, next: OrderStatus): Promise<Result> {
  const user = await actor("order:edit");
  if (!isUser(user)) return user;
  const status = orderStatusSchema.safeParse(next);
  if (!status.success || status.data === "CANCELLED") return { error: "Use Cancel order to cancel." };

  const o = await db.order.findUnique({ where: { id: orderId }, select: { code: true, status: true, paymentStatus: true, customerId: true, enquiryId: true, dispatchedOn: true, deliveredOn: true } });
  if (!o) return { error: "Order not found." };
  if (o.status === "CANCELLED") return { error: "This order is cancelled. Restore it first." };
  if (o.status === status.data) return { ok: true };
  if (status.data === "COMPLETED" && o.paymentStatus !== "PAID") return { error: "Record the full payment before completing the order." };

  const today = todayDbDate();
  // A delivered order that is already paid goes straight to Completed.
  const target: OrderStatus = status.data === "DELIVERED" && o.paymentStatus === "PAID" ? "COMPLETED" : status.data;
  const reached = (s: OrderStatus) => ["DISPATCHED", "DELIVERED", "COMPLETED"].indexOf(target) >= ["DISPATCHED", "DELIVERED", "COMPLETED"].indexOf(s);
  await db.$transaction(async (tx) => {
    const r = await tx.order.updateMany({
      where: { id: orderId, status: o.status },
      data: {
        status: target,
        dispatchedOn: o.dispatchedOn ?? (reached("DISPATCHED") ? today : null),
        deliveredOn: o.deliveredOn ?? (reached("DELIVERED") ? today : null),
      },
    });
    if (r.count === 0) throw new Error("conflict");
    await log(tx, o, `${o.code} moved from ${ORDER_STATUS_LABELS[o.status]} to ${ORDER_STATUS_LABELS[target]}`, user.id);
  }).catch((e) => {
    if (e instanceof Error && e.message === "conflict") return;
    throw e;
  });
  refresh();
  return { ok: true };
}

export async function cancelOrderAction(orderId: string, reason: string): Promise<Result> {
  const user = await actor("order:cancel");
  if (!isUser(user)) return user;
  const why = reason.trim().slice(0, 1000);
  if (!why) return { error: "Give a reason for cancelling." };
  const o = await db.order.findUnique({ where: { id: orderId }, select: { code: true, status: true, customerId: true, enquiryId: true, amountPaid: true, currency: true } });
  if (!o) return { error: "Order not found." };
  if (o.status === "CANCELLED") return { ok: true };
  if (o.status === "COMPLETED") return { error: "A completed order can't be cancelled." };
  await db.$transaction(async (tx) => {
    await tx.order.update({ where: { id: orderId }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: why } });
    const paid = Number(o.amountPaid);
    await log(tx, o, `${o.code} cancelled: ${why}${paid > 0 ? ` (${formatMoneyExact(paid, o.currency)} received, refund if due)` : ""}`, user.id);
  });
  refresh();
  return { ok: true };
}

export async function restoreOrderAction(orderId: string): Promise<Result> {
  const user = await actor("order:cancel");
  if (!isUser(user)) return user;
  const o = await db.order.findUnique({ where: { id: orderId }, select: { code: true, status: true, customerId: true, enquiryId: true } });
  if (!o || o.status !== "CANCELLED") return { ok: true };
  await db.$transaction(async (tx) => {
    await tx.order.update({ where: { id: orderId }, data: { status: "CONFIRMED", cancelledAt: null, cancelReason: null } });
    await log(tx, o, `${o.code} restored after cancellation`, user.id);
    await settle(tx, orderId);
  });
  refresh();
  return { ok: true };
}

// ── Delivery details ────────────────────────────────────────────────────────

export async function updateOrderDetailsAction(orderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const values = formToObject(formData);
  const user = await actor("order:edit");
  if (!isUser(user)) return { ...user, values };
  const parsed = orderDetailsSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  const o = await db.order.findUnique({ where: { id: orderId }, select: { orderedOn: true } });
  if (!o) return { error: "Order not found.", values };
  const d = parsed.data;
  for (const k of ["expectedDeliveryOn", "dispatchedOn", "deliveredOn"] as const) {
    const v = d[k];
    if (v && v < o.orderedOn) return { error: "Please fix the highlighted fields.", fieldErrors: { [k]: ["Before the order date"] }, values };
  }
  await db.order.update({ where: { id: orderId }, data: d });
  refresh();
  return { ok: true, message: "Saved" };
}

// ── Payments ────────────────────────────────────────────────────────────────

export async function recordPaymentAction(orderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const values = formToObject(formData);
  const user = await actor("payment:record");
  if (!isUser(user)) return { ...user, values };
  const parsed = paymentSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  const p = parsed.data;

  const fail = (field: string, msg: string): FormState => ({ error: "Please fix the highlighted fields.", fieldErrors: { [field]: [msg] }, values });
  const result = await db.$transaction(async (tx) => {
    // Lock the order row so two people recording at once can't overpay it.
    await tx.$executeRaw`SELECT 1 FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const o = await tx.order.findUnique({
      where: { id: orderId },
      select: { code: true, status: true, currency: true, orderValue: true, orderedOn: true, customerId: true, enquiryId: true, payments: { select: { type: true, amount: true } } },
    });
    if (!o) return { error: "Order not found.", values } satisfies FormState;
    const s = summarisePayments(o.orderValue, o.payments);
    if (o.status === "CANCELLED" && p.type !== "REFUND") return { error: "This order is cancelled. Only refunds can be recorded.", values } satisfies FormState;
    if (p.type === "REFUND" && p.amount > s.net + 0.001) return fail("amount", `Refund is more than the ${formatMoneyExact(s.net, o.currency)} received`);
    if (p.type !== "REFUND" && p.amount > s.balance + 0.001) return fail("amount", `More than the ${formatMoneyExact(s.balance, o.currency)} still due`);
    if (p.paidOn! < o.orderedOn) return fail("paidOn", "Before the order date");

    await tx.payment.create({
      data: { orderId, type: p.type, method: p.method, amount: p.amount, paidOn: p.paidOn!, reference: p.reference, notes: p.notes, recordedById: user.id },
    });
    const verb = p.type === "REFUND" ? "Refund of" : `${PAYMENT_TYPE_LABELS[p.type]} of`;
    const after = await settle(tx, orderId);
    await log(
      tx,
      o,
      `${verb} ${formatMoneyExact(p.amount, o.currency)} ${p.type === "REFUND" ? "paid" : "received"} for ${o.code} (${PAYMENT_METHOD_LABELS[p.method]}${p.reference ? `, ref ${p.reference}` : ""})${after.summary.balance > 0 ? ` — ${formatMoneyExact(after.summary.balance, o.currency)} still due` : " — fully paid"}`,
      user.id,
    );
    return null;
  });
  if (result) return result;
  refresh();
  return { ok: true, message: "Payment recorded" };
}

export async function deletePaymentAction(paymentId: string): Promise<Result> {
  const user = await actor("payment:record");
  if (!isUser(user)) return user;
  const pay = await db.payment.findUnique({
    where: { id: paymentId },
    select: { orderId: true, type: true, amount: true, paidOn: true, order: { select: { code: true, currency: true, customerId: true, enquiryId: true } } },
  });
  if (!pay) return { ok: true };
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "Order" WHERE id = ${pay.orderId} FOR UPDATE`;
    await tx.payment.delete({ where: { id: paymentId } });
    await settle(tx, pay.orderId);
    await log(tx, pay.order, `${PAYMENT_TYPE_LABELS[pay.type]} of ${formatMoneyExact(pay.amount, pay.order.currency)} removed from ${pay.order.code}`, user.id);
  });
  refresh();
  return { ok: true };
}
