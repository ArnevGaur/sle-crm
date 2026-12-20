import "server-only";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import type { OrderStatus, PaymentMethod, PaymentType } from "@/generated/prisma/enums";
import { ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS, PAYMENT_TYPE_LABELS } from "@/lib/labels";
import { dateKeyToDbDate } from "@/lib/time";

export const PAGE_SIZE = 25;

const OPEN: OrderStatus[] = ["CONFIRMED", "PAYMENT_PENDING", "PROCESSING", "DISPATCHED", "DELIVERED"];
const DUE = { status: { not: "CANCELLED" as const }, paymentStatus: { in: ["UNPAID" as const, "PARTIALLY_PAID" as const] } };

export type OrderFilters = { q?: string; status?: string; payment?: string; page?: number };

export async function listOrders(f: OrderFilters) {
  const and: Prisma.OrderWhereInput[] = [];
  const q = f.q?.trim();
  if (q) {
    and.push({
      OR: [
        { code: { contains: q, mode: "insensitive" } },
        { customer: { name: { contains: q, mode: "insensitive" } } },
        { customer: { businessName: { contains: q, mode: "insensitive" } } },
        { customer: { code: { contains: q, mode: "insensitive" } } },
        { quotation: { code: { contains: q, mode: "insensitive" } } },
        { items: { some: { description: { contains: q, mode: "insensitive" } } } },
      ],
    });
  }
  if (f.status === "open") and.push({ status: { in: OPEN } });
  else if (f.status && f.status in ORDER_STATUS_LABELS) and.push({ status: f.status as OrderStatus });
  if (f.payment === "due") and.push(DUE);
  else if (f.payment === "paid") and.push({ paymentStatus: "PAID" });
  const where: Prisma.OrderWhereInput = and.length ? { AND: and } : {};

  const page = Math.max(1, f.page ?? 1);
  const [total, rows, due] = await Promise.all([
    db.order.count({ where }),
    db.order.findMany({
      where,
      orderBy: [{ orderedOn: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        code: true,
        status: true,
        paymentStatus: true,
        orderedOn: true,
        expectedDeliveryOn: true,
        currency: true,
        orderValue: true,
        amountPaid: true,
        customer: { select: { id: true, name: true, businessName: true } },
        quotation: { select: { id: true, code: true } },
        _count: { select: { items: true } },
      },
    }),
    outstandingByCurrency({ AND: [...and, DUE] }),
  ]);
  return { total, rows, page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)), due };
}

/** Sum of balances still owed, per currency, for orders matching `where`. */
export async function outstandingByCurrency(where: Prisma.OrderWhereInput = DUE) {
  const groups = await db.order.groupBy({
    by: ["currency"],
    where,
    _sum: { orderValue: true, amountPaid: true },
    _count: { _all: true },
  });
  return groups
    .map((g) => ({
      currency: g.currency,
      amount: Number(g._sum.orderValue ?? 0) - Number(g._sum.amountPaid ?? 0),
      orders: g._count._all,
    }))
    .filter((g) => g.orders > 0)
    .sort((a, b) => (a.currency === "INR" ? -1 : b.currency === "INR" ? 1 : a.currency.localeCompare(b.currency)));
}

export async function getOrder(id: string) {
  return db.order.findUnique({
    where: { id },
    include: {
      customer: { select: { id: true, code: true, name: true, businessName: true, phone: true, email: true, addressLine: true, city: true, state: true, pincode: true, country: true } },
      quotation: { select: { id: true, code: true, subtotal: true, discountTotal: true, taxTotal: true, grandTotal: true } },
      enquiry: { select: { id: true, code: true, stage: true } },
      createdBy: { select: { name: true } },
      items: { orderBy: { sortOrder: "asc" }, include: { product: { select: { sku: true } } } },
      payments: { orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }], include: { recordedBy: { select: { name: true } } } },
    },
  });
}

export async function ordersForCustomer(customerId: string) {
  return db.order.findMany({
    where: { customerId },
    orderBy: { orderedOn: "desc" },
    take: 20,
    select: { id: true, code: true, status: true, paymentStatus: true, orderedOn: true, currency: true, orderValue: true, amountPaid: true },
  });
}

export async function ordersForEnquiry(enquiryId: string) {
  return db.order.findMany({
    where: { enquiryId },
    orderBy: { orderedOn: "desc" },
    select: { id: true, code: true, status: true, paymentStatus: true, orderedOn: true, currency: true, orderValue: true, amountPaid: true },
  });
}

/** Accepted quotation ready to convert, with what the order form needs. */
export async function quotationForOrder(quotationId: string) {
  return db.quotation.findUnique({
    where: { id: quotationId },
    select: {
      id: true,
      code: true,
      status: true,
      currency: true,
      grandTotal: true,
      order: { select: { id: true } },
      enquiry: { select: { code: true } },
      customer: { select: { id: true, name: true, businessName: true, addressLine: true, city: true, state: true, pincode: true, country: true } },
      _count: { select: { items: true } },
    },
  });
}

export type PaymentFilters = { month?: string; type?: string; method?: string; page?: number };

export async function listPayments(f: PaymentFilters) {
  const and: Prisma.PaymentWhereInput[] = [];
  if (f.month && /^\d{4}-\d{2}$/.test(f.month)) {
    const start = dateKeyToDbDate(`${f.month}-01`)!;
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    and.push({ paidOn: { gte: start, lt: end } });
  }
  if (f.type && f.type in PAYMENT_TYPE_LABELS) and.push({ type: f.type as PaymentType });
  if (f.method && f.method in PAYMENT_METHOD_LABELS) and.push({ method: f.method as PaymentMethod });
  const where: Prisma.PaymentWhereInput = and.length ? { AND: and } : {};

  const page = Math.max(1, f.page ?? 1);
  const [total, rows, sums] = await Promise.all([
    db.payment.count({ where }),
    db.payment.findMany({
      where,
      orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        order: { select: { id: true, code: true, currency: true, customer: { select: { id: true, name: true } } } },
        recordedBy: { select: { name: true } },
      },
    }),
    db.payment.findMany({ where, select: { type: true, amount: true, order: { select: { currency: true } } } }),
  ]);
  // Net received per currency for the filtered period (refunds subtract).
  const totals = new Map<string, number>();
  for (const s of sums) {
    const v = Math.round(Number(s.amount) * 100) * (s.type === "REFUND" ? -1 : 1);
    totals.set(s.order.currency, (totals.get(s.order.currency) ?? 0) + v);
  }
  return {
    total,
    rows,
    page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    totals: [...totals.entries()].map(([currency, minor]) => ({ currency, amount: minor / 100 })).sort((a) => (a.currency === "INR" ? -1 : 1)),
  };
}

/** Money figures for the dashboard: balances owed, oldest unpaid orders, this month's receipts. */
export async function ordersDashboard(monthKey: string) {
  const start = dateKeyToDbDate(`${monthKey}-01`)!;
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const [due, dueOrders, monthPayments] = await Promise.all([
    outstandingByCurrency(),
    db.order.findMany({
      where: DUE,
      orderBy: [{ orderedOn: "asc" }],
      take: 8,
      select: { id: true, code: true, status: true, paymentStatus: true, orderedOn: true, currency: true, orderValue: true, amountPaid: true, customer: { select: { name: true } } },
    }),
    db.payment.findMany({ where: { paidOn: { gte: start, lt: end } }, select: { type: true, amount: true, order: { select: { currency: true } } } }),
  ]);
  const received = new Map<string, number>();
  for (const p of monthPayments) {
    const v = Math.round(Number(p.amount) * 100) * (p.type === "REFUND" ? -1 : 1);
    received.set(p.order.currency, (received.get(p.order.currency) ?? 0) + v);
  }
  return {
    due,
    dueOrders,
    receivedThisMonth: [...received.entries()].map(([currency, minor]) => ({ currency, amount: minor / 100 })).sort((a) => (a.currency === "INR" ? -1 : 1)),
  };
}

/**
 * Net payments received per calendar month (refunds subtract) for the last
 * `months` months including the current one, per currency.
 */
export async function monthlyReceipts(currentMonthKey: string, months = 6) {
  const [y, m] = currentMonthKey.split("-").map(Number);
  const keys = Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (months - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
  const start = dateKeyToDbDate(`${keys[0]}-01`)!;
  const rows = await db.payment.findMany({
    where: { paidOn: { gte: start } },
    select: { type: true, amount: true, paidOn: true, order: { select: { currency: true } } },
  });
  const byCurrency = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const key = r.paidOn.toISOString().slice(0, 7);
    const series = byCurrency.get(r.order.currency) ?? new Map<string, number>();
    const v = Math.round(Number(r.amount) * 100) * (r.type === "REFUND" ? -1 : 1);
    series.set(key, (series.get(key) ?? 0) + v);
    byCurrency.set(r.order.currency, series);
  }
  const series = (currency: string) => keys.map((key) => ({ month: key, amount: (byCurrency.get(currency)?.get(key) ?? 0) / 100 }));
  return {
    inr: series("INR"),
    otherCurrencies: [...byCurrency.keys()].filter((c) => c !== "INR").map((c) => ({ currency: c, total: series(c).reduce((s, p) => s + p.amount, 0) })),
  };
}
