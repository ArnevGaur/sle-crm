import "server-only";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import type { CustomerCategory, LeadSource } from "@/generated/prisma/enums";
import { CATEGORY_LABELS, SOURCE_LABELS } from "@/lib/labels";
import { normalizePhone } from "@/lib/validation";

export const PAGE_SIZE = 25;

export type CustomerFilters = { q?: string; category?: string; source?: string; page?: number };

export function customerSearchWhere(q: string | undefined): Prisma.CustomerWhereInput {
  const term = q?.trim();
  if (!term) return {};
  const digits = normalizePhone(term);
  return {
    OR: [
      { name: { contains: term, mode: "insensitive" } },
      { businessName: { contains: term, mode: "insensitive" } },
      { email: { contains: term, mode: "insensitive" } },
      { code: { contains: term, mode: "insensitive" } },
      { city: { contains: term, mode: "insensitive" } },
      ...(digits.length >= 3 ? [{ phoneNormalized: { contains: digits } }] : []),
    ],
  };
}

export async function listCustomers(filters: CustomerFilters) {
  const where: Prisma.CustomerWhereInput = {
    ...customerSearchWhere(filters.q),
    ...(filters.category && filters.category in CATEGORY_LABELS ? { category: filters.category as CustomerCategory } : {}),
    ...(filters.source && filters.source in SOURCE_LABELS ? { source: filters.source as LeadSource } : {}),
  };
  const page = Math.max(1, filters.page ?? 1);
  const [total, rows] = await Promise.all([
    db.customer.count({ where }),
    db.customer.findMany({
      where,
      orderBy: [{ lastInteractionAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        code: true,
        name: true,
        businessName: true,
        phone: true,
        email: true,
        city: true,
        category: true,
        source: true,
        lastInteractionAt: true,
        _count: { select: { enquiries: true } },
      },
    }),
  ]);
  return { total, rows, page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function getCustomerProfile(id: string) {
  return db.customer.findUnique({
    where: { id },
    include: {
      createdBy: { select: { name: true } },
      enquiries: {
        orderBy: { receivedAt: "desc" },
        select: {
          id: true,
          code: true,
          productInterest: true,
          stage: true,
          priority: true,
          receivedAt: true,
          nextFollowUpOn: true,
          assignedTo: { select: { name: true } },
        },
      },
      interactions: {
        orderBy: { occurredAt: "desc" },
        take: 100,
        select: {
          id: true,
          type: true,
          summary: true,
          occurredAt: true,
          user: { select: { name: true } },
          enquiry: { select: { id: true, code: true } },
        },
      },
      quotations: {
        where: { status: { not: "REVISED" } },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: { id: true, code: true, status: true, approvedById: true, grandTotal: true, currency: true, issuedOn: true },
      },
      requirementSheets: {
        orderBy: { createdAt: "desc" },
        take: 20,
        select: { id: true, code: true, createdAt: true, items: { orderBy: { sortOrder: "asc" }, take: 3, select: { productName: true, quantity: true } }, _count: { select: { items: true } } },
      },
      orders: {
        orderBy: { orderedOn: "desc" },
        select: { id: true, code: true, orderedOn: true, status: true, orderValue: true, amountPaid: true, currency: true, paymentStatus: true },
      },
    },
  });
}

export async function searchCustomersForPicker(q: string) {
  if (!q.trim()) return [];
  return db.customer.findMany({
    where: customerSearchWhere(q),
    orderBy: { lastInteractionAt: { sort: "desc", nulls: "last" } },
    take: 10,
    select: { id: true, code: true, name: true, phone: true, businessName: true, city: true },
  });
}
