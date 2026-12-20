import "server-only";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { getCompanySettings } from "@/server/settings";
import { buildQuoteDoc } from "@/lib/quote-doc";

// Link-preview fetchers (WhatsApp, Facebook, Slack…) open links as soon as they're
// pasted; they must not count as the customer viewing the quotation.
const BOT = /bot|crawl|spider|preview|whatsapp|facebookexternalhit|facebot|slack|telegram|discord|skype|linkedin|google|bing|curl|wget|python|headless/i;

export async function quotationByToken(token: string) {
  if (!/^[\w-]{20,40}$/.test(token)) return null;
  const q = await db.quotation.findUnique({
    where: { shareToken: token },
    include: {
      customer: true,
      items: { orderBy: { sortOrder: "asc" }, include: { product: { select: { sku: true } } } },
      nextVersion: { select: { status: true, shareToken: true } },
    },
  });
  if (!q || q.status === "DRAFT" || q.status === "PENDING_APPROVAL") return null;
  return { q, doc: buildQuoteDoc(q, await getCompanySettings()) };
}

/**
 * Whether this request is the customer looking (not staff, not a link-preview bot).
 * Read during the request; `after()` callbacks can't access headers.
 */
export async function isCustomerVisit(): Promise<boolean> {
  const [h, c] = await Promise.all([headers(), cookies()]);
  if (BOT.test(h.get("user-agent") ?? "")) return false;
  return !(await verifySession(c.get(SESSION_COOKIE)?.value));
}

/** Record the first customer view: SENT → VIEWED. */
export async function recordCustomerView(quoteId: string) {
  const now = new Date();
  await db.$transaction(async (tx) => {
    const q = await tx.quotation.findUnique({ where: { id: quoteId }, select: { code: true, status: true, viewedAt: true, customerId: true, enquiryId: true } });
    if (!q || q.viewedAt) return;
    await tx.quotation.update({ where: { id: quoteId }, data: { viewedAt: now, ...(q.status === "SENT" ? { status: "VIEWED" } : {}) } });
    await tx.interaction.create({
      data: { customerId: q.customerId, enquiryId: q.enquiryId, type: "SYSTEM", summary: `Customer opened quotation ${q.code}`, occurredAt: now },
    });
  });
}
