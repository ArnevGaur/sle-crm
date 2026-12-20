import "server-only";
import type { RecipientStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";

export type RecipientCounts = Record<RecipientStatus, number> & { total: number };

const emptyCounts = (): RecipientCounts => ({ PENDING: 0, SENT: 0, FAILED: 0, SKIPPED: 0, total: 0 });

async function countsFor(ids: string[]) {
  const rows = ids.length
    ? await db.campaignRecipient.groupBy({ by: ["campaignId", "status"], where: { campaignId: { in: ids } }, _count: { _all: true } })
    : [];
  const out = new Map<string, RecipientCounts>();
  for (const r of rows) {
    const c = out.get(r.campaignId) ?? emptyCounts();
    c[r.status] = r._count._all;
    c.total += r._count._all;
    out.set(r.campaignId, c);
  }
  return out;
}

export async function listCampaigns() {
  const campaigns = await db.campaign.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { createdBy: { select: { name: true } } },
  });
  const counts = await countsFor(campaigns.map((c) => c.id));
  return campaigns.map((c) => ({ ...c, counts: counts.get(c.id) ?? emptyCounts() }));
}

export async function getCampaign(id: string) {
  const c = await db.campaign.findUnique({ where: { id }, include: { createdBy: { select: { name: true } } } });
  if (!c) return null;
  const counts = (await countsFor([id])).get(id) ?? emptyCounts();
  return { ...c, counts };
}

const recipientInclude = {
  customer: { select: { id: true, code: true, name: true, businessName: true, city: true } },
  sentBy: { select: { name: true } },
} as const;

/** WhatsApp queue: who's still to message, oldest first. */
export function pendingRecipients(campaignId: string, take = 50) {
  return db.campaignRecipient.findMany({ where: { campaignId, status: "PENDING" }, orderBy: { id: "asc" }, take, include: recipientInclude });
}

/** Everyone already handled: failures first so they're seen, then most recent first. */
export async function handledRecipients(campaignId: string, take = 200) {
  const rows = await db.campaignRecipient.findMany({
    where: { campaignId, status: { not: "PENDING" } },
    orderBy: [{ sentAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
    take,
    include: recipientInclude,
  });
  const rank = { FAILED: 0, SENT: 1, SKIPPED: 2, PENDING: 3 } as const;
  return rows.sort((a, b) => rank[a.status] - rank[b.status]);
}
