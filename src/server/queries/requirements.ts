import "server-only";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

export const PAGE_SIZE = 25;

export async function listRequirements(f: { q?: string; page?: number }) {
  const q = f.q?.trim();
  const where: Prisma.RequirementSheetWhereInput = q
    ? {
        OR: [
          { code: { contains: q, mode: "insensitive" } },
          { customer: { name: { contains: q, mode: "insensitive" } } },
          { customer: { businessName: { contains: q, mode: "insensitive" } } },
          { customer: { code: { contains: q, mode: "insensitive" } } },
          { enquiry: { code: { contains: q, mode: "insensitive" } } },
          { items: { some: { productName: { contains: q, mode: "insensitive" } } } },
        ],
      }
    : {};
  const page = Math.max(1, f.page ?? 1);
  const [total, rows] = await Promise.all([
    db.requirementSheet.count({ where }),
    db.requirementSheet.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        code: true,
        createdAt: true,
        expectedDeliveryOn: true,
        budget: true,
        customer: { select: { id: true, name: true, businessName: true, city: true, state: true, country: true } },
        enquiry: { select: { id: true, code: true } },
        items: { orderBy: { sortOrder: "asc" }, take: 3, select: { productName: true, quantity: true } },
        _count: { select: { items: true, attachments: true, quotations: true } },
      },
    }),
  ]);
  return { total, rows, page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function getRequirement(id: string) {
  return db.requirementSheet.findUnique({
    where: { id },
    include: {
      customer: { select: { id: true, code: true, name: true, phone: true, email: true, businessName: true, city: true, state: true, country: true } },
      enquiry: { select: { id: true, code: true, productInterest: true, stage: true } },
      items: { orderBy: { sortOrder: "asc" }, include: { product: { select: { id: true, sku: true } } } },
      attachments: { orderBy: { createdAt: "asc" }, select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true } },
      createdBy: { select: { name: true } },
      quotations: { orderBy: { createdAt: "desc" }, select: { id: true, code: true, status: true, approvedById: true, grandTotal: true, currency: true } },
    },
  });
}

/** Enquiries a sheet can be linked to: the customer's open ones plus anything recent. */
export async function enquiriesForCustomer(customerId: string) {
  return db.enquiry.findMany({
    where: { customerId },
    orderBy: { receivedAt: "desc" },
    take: 50,
    select: { id: true, code: true, productInterest: true, stage: true },
  });
}

export async function productCatalogue() {
  return db.product.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, category: true, sku: true, unitPrice: true, taxRatePct: true },
  });
}

export async function requirementsForEnquiry(enquiryId: string) {
  return db.requirementSheet.findMany({
    where: { enquiryId },
    orderBy: { createdAt: "desc" },
    select: { id: true, code: true, createdAt: true, _count: { select: { items: true, attachments: true } } },
  });
}
