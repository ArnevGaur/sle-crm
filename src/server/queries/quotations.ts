import "server-only";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import type { QuotationStatus } from "@/generated/prisma/enums";
import { QUOTATION_STATUS_LABELS } from "@/lib/labels";

export const PAGE_SIZE = 25;

export type QuotationFilters = { q?: string; status?: string; page?: number; mine?: boolean };

export async function listQuotations(f: QuotationFilters, currentUserId: string) {
  const and: Prisma.QuotationWhereInput[] = [];
  const q = f.q?.trim();
  if (q) {
    and.push({
      OR: [
        { code: { contains: q, mode: "insensitive" } },
        { customer: { name: { contains: q, mode: "insensitive" } } },
        { customer: { businessName: { contains: q, mode: "insensitive" } } },
        { customer: { code: { contains: q, mode: "insensitive" } } },
        { enquiry: { code: { contains: q, mode: "insensitive" } } },
        { items: { some: { description: { contains: q, mode: "insensitive" } } } },
      ],
    });
  }
  if (f.status === "approval") and.push({ status: "PENDING_APPROVAL" });
  else if (f.status === "active") and.push({ status: { notIn: ["REVISED"] } });
  else if (f.status === "open") and.push({ status: { in: ["SENT", "VIEWED"] } });
  else if (f.status && f.status in QUOTATION_STATUS_LABELS) and.push({ status: f.status as QuotationStatus });
  if (f.mine) and.push({ createdById: currentUserId });
  const where: Prisma.QuotationWhereInput = and.length ? { AND: and } : {};

  const page = Math.max(1, f.page ?? 1);
  const [total, rows] = await Promise.all([
    db.quotation.count({ where }),
    db.quotation.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        code: true,
        version: true,
        status: true,
        approvedById: true,
        issuedOn: true,
        validUntil: true,
        grandTotal: true,
        currency: true,
        customer: { select: { id: true, name: true, businessName: true } },
        enquiry: { select: { id: true, code: true } },
        createdBy: { select: { name: true } },
        _count: { select: { items: true } },
      },
    }),
  ]);
  return { total, rows, page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function getQuotation(id: string) {
  return db.quotation.findUnique({
    where: { id },
    include: {
      customer: true,
      enquiry: { select: { id: true, code: true, productInterest: true, stage: true } },
      requirementSheet: { select: { id: true, code: true } },
      items: { orderBy: { sortOrder: "asc" }, include: { product: { select: { sku: true } } } },
      createdBy: { select: { id: true, name: true, role: true } },
      approvedBy: { select: { name: true } },
      previousVersion: { select: { id: true, code: true, status: true } },
      nextVersion: { select: { id: true, code: true, status: true } },
      order: { select: { id: true, code: true } },
    },
  });
}

export type QuotationDetail = NonNullable<Awaited<ReturnType<typeof getQuotation>>>;

/** All versions in a revision chain (oldest first), for the version history. */
export async function quotationVersions(code: string) {
  const base = code.replace(/-R\d+$/, "");
  return db.quotation.findMany({
    where: { OR: [{ code: base }, { code: { startsWith: `${base}-R` } }] },
    orderBy: { version: "asc" },
    select: { id: true, code: true, version: true, status: true, approvedById: true, grandTotal: true, currency: true, createdAt: true },
  });
}

export async function quotationsCount(status: QuotationStatus) {
  return db.quotation.count({ where: { status } });
}
