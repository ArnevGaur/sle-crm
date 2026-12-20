import "server-only";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import type { EnquiryStage, LeadSource, Priority } from "@/generated/prisma/enums";
import { OPEN_STAGES, PRIORITY_LABELS, SOURCE_LABELS, STAGE_LABELS } from "@/lib/labels";
import { todayDbDate } from "@/lib/time";

export const PAGE_SIZE = 25;

export type EnquiryFilters = {
  q?: string;
  stage?: string; // a stage, or "open"
  priority?: string;
  source?: string;
  assignee?: string; // user id, "me", or "none"
  followUp?: string; // "overdue" | "today"
  page?: number;
};

export function enquiryWhere(f: EnquiryFilters, currentUserId: string): Prisma.EnquiryWhereInput {
  const and: Prisma.EnquiryWhereInput[] = [];
  const q = f.q?.trim();
  if (q) {
    and.push({
      OR: [
        { code: { contains: q, mode: "insensitive" } },
        { productInterest: { contains: q, mode: "insensitive" } },
        { productCategory: { contains: q, mode: "insensitive" } },
        { customer: { name: { contains: q, mode: "insensitive" } } },
        { customer: { businessName: { contains: q, mode: "insensitive" } } },
        { customer: { code: { contains: q, mode: "insensitive" } } },
      ],
    });
  }
  if (f.stage === "open") and.push({ stage: { in: OPEN_STAGES } });
  else if (f.stage && f.stage in STAGE_LABELS) and.push({ stage: f.stage as EnquiryStage });
  if (f.priority && f.priority in PRIORITY_LABELS) and.push({ priority: f.priority as Priority });
  if (f.source && f.source in SOURCE_LABELS) and.push({ source: f.source as LeadSource });
  if (f.assignee === "me") and.push({ assignedToId: currentUserId });
  else if (f.assignee === "none") and.push({ assignedToId: null });
  else if (f.assignee) and.push({ assignedToId: f.assignee });

  const today = todayDbDate();
  if (f.followUp === "overdue") and.push({ nextFollowUpOn: { lt: today }, stage: { in: OPEN_STAGES } });
  if (f.followUp === "today") and.push({ nextFollowUpOn: today, stage: { in: OPEN_STAGES } });
  return and.length ? { AND: and } : {};
}

const listSelect = {
  id: true,
  code: true,
  productInterest: true,
  productCategory: true,
  source: true,
  stage: true,
  priority: true,
  receivedAt: true,
  nextFollowUpOn: true,
  customer: { select: { id: true, name: true, code: true, businessName: true } },
  assignedTo: { select: { id: true, name: true } },
} satisfies Prisma.EnquirySelect;

export async function listEnquiries(f: EnquiryFilters, currentUserId: string) {
  const where = enquiryWhere(f, currentUserId);
  const page = Math.max(1, f.page ?? 1);
  const [total, rows] = await Promise.all([
    db.enquiry.count({ where }),
    db.enquiry.findMany({
      where,
      orderBy: [{ receivedAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: listSelect,
    }),
  ]);
  return { total, rows, page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

/** Board data: every open enquiry, plus enquiries closed in the last 30 days. */
export async function pipelineEnquiries(assignee: string | undefined, currentUserId: string) {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const base = enquiryWhere({ assignee }, currentUserId);
  return db.enquiry.findMany({
    where: { AND: [base, { OR: [{ stage: { in: OPEN_STAGES } }, { closedAt: { gte: since } }] }] },
    orderBy: [{ nextFollowUpOn: { sort: "asc", nulls: "last" } }, { receivedAt: "desc" }],
    select: listSelect,
    take: 1000,
  });
}

export async function getEnquiry(id: string) {
  return db.enquiry.findUnique({
    where: { id },
    include: {
      customer: true,
      assignedTo: { select: { id: true, name: true } },
      createdBy: { select: { name: true } },
      quotations: {
        orderBy: { createdAt: "desc" },
        where: { status: { not: "REVISED" } },
        select: { id: true, code: true, status: true, approvedById: true, grandTotal: true, currency: true, issuedOn: true },
      },
      requirementSheets: {
        orderBy: { createdAt: "desc" },
        select: { id: true, code: true, createdAt: true, items: { orderBy: { sortOrder: "asc" }, take: 3, select: { productName: true, quantity: true } }, _count: { select: { items: true, attachments: true } } },
      },
      orders: {
        orderBy: { orderedOn: "desc" },
        select: { id: true, code: true, status: true, paymentStatus: true, orderedOn: true, currency: true, orderValue: true, amountPaid: true },
      },
      stageChanges: { orderBy: { changedAt: "desc" }, include: { changedBy: { select: { name: true } } } },
      interactions: {
        orderBy: { occurredAt: "desc" },
        select: { id: true, type: true, summary: true, occurredAt: true, user: { select: { name: true } } },
      },
    },
  });
}

export async function activeTeam() {
  return db.user.findMany({
    where: { active: true, role: { in: ["ADMIN", "MANAGEMENT", "SALES"] } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}
