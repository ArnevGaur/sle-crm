import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { normalizePhone } from "@/lib/validation";
import { customerSearchWhere } from "@/server/queries/customers";
import { ORDER_STATUS_LABELS, QUOTATION_STATUS_LABELS, STAGE_LABELS } from "@/lib/labels";

export type SearchHit = { kind: "customer" | "enquiry" | "quotation" | "order"; id: string; href: string; title: string; meta: string };

const TAKE = 5;

/** Quick search for the Cmd+K palette. Only returns record types the user may see. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ hits: [] }, { status: 401 });
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return Response.json({ hits: [] });

  const text = { contains: q, mode: "insensitive" as const };
  const digits = normalizePhone(q);
  const byCustomer = { customer: { OR: [{ name: text }, { businessName: text }, ...(digits.length >= 3 ? [{ phoneNormalized: { contains: digits } }] : [])] } };

  const [customers, enquiries, quotations, orders] = await Promise.all([
    can(user.role, "customer:view")
      ? db.customer.findMany({
          where: customerSearchWhere(q),
          orderBy: { lastInteractionAt: { sort: "desc", nulls: "last" } },
          take: TAKE,
          select: { id: true, code: true, name: true, phone: true, businessName: true, city: true },
        })
      : [],
    can(user.role, "enquiry:view")
      ? db.enquiry.findMany({
          where: { OR: [{ code: text }, { productInterest: text }, byCustomer] },
          orderBy: { receivedAt: "desc" },
          take: TAKE,
          select: { id: true, code: true, productInterest: true, stage: true, customer: { select: { name: true } } },
        })
      : [],
    can(user.role, "quotation:view")
      ? db.quotation.findMany({
          where: { status: { not: "REVISED" }, OR: [{ code: text }, byCustomer] },
          orderBy: { createdAt: "desc" },
          take: TAKE,
          select: { id: true, code: true, status: true, customer: { select: { name: true } } },
        })
      : [],
    can(user.role, "order:view")
      ? db.order.findMany({
          where: { OR: [{ code: text }, byCustomer] },
          orderBy: { orderedOn: "desc" },
          take: TAKE,
          select: { id: true, code: true, status: true, customer: { select: { name: true } } },
        })
      : [],
  ]);

  const hits: SearchHit[] = [
    ...customers.map((c) => ({ kind: "customer" as const, id: c.id, href: `/customers/${c.id}`, title: c.name, meta: [c.code, c.phone, c.businessName, c.city].filter(Boolean).join(" · ") })),
    ...enquiries.map((e) => ({ kind: "enquiry" as const, id: e.id, href: `/enquiries/${e.id}`, title: e.productInterest, meta: `${e.code} · ${e.customer.name} · ${STAGE_LABELS[e.stage]}` })),
    ...quotations.map((x) => ({ kind: "quotation" as const, id: x.id, href: `/quotations/${x.id}`, title: x.code, meta: `${x.customer.name} · ${QUOTATION_STATUS_LABELS[x.status]}` })),
    ...orders.map((o) => ({ kind: "order" as const, id: o.id, href: `/orders/${o.id}`, title: o.code, meta: `${o.customer.name} · ${ORDER_STATUS_LABELS[o.status]}` })),
  ];
  return Response.json({ hits }, { headers: { "Cache-Control": "private, no-store" } });
}
