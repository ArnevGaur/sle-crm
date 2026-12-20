import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { CampaignChannel } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { OPEN_STAGES } from "@/lib/labels";
import { dateKeyToDbDate } from "@/lib/time";
import type { AudienceFilter } from "@/lib/marketing";

/** Customers matching the segment, before channel rules (email address, opt-in). */
export function segmentWhere(a: AudienceFilter): Prisma.CustomerWhereInput {
  const and: Prisma.CustomerWhereInput[] = [];
  if (a.sources.length) and.push({ source: { in: a.sources } });
  if (a.categories.length) and.push({ category: { in: a.categories } });
  if (a.city) and.push({ city: { contains: a.city, mode: "insensitive" } });
  const since = a.addedSince ? dateKeyToDbDate(a.addedSince) : null;
  if (since) and.push({ createdAt: { gte: since } });

  const won: Prisma.CustomerWhereInput = { OR: [{ orders: { some: {} } }, { enquiries: { some: { stage: "CONVERTED" } } }] };
  switch (a.group) {
    case "open":
      and.push({ enquiries: { some: { stage: { in: OPEN_STAGES } } } });
      break;
    case "won":
      and.push(won);
      break;
    case "lost":
      and.push({ enquiries: { some: { stage: "LOST" } } }, { enquiries: { none: { stage: { in: [...OPEN_STAGES, "CONVERTED"] } } } }, { orders: { none: {} } });
      break;
    case "none":
      and.push({ enquiries: { none: {} } }, { orders: { none: {} } });
      break;
  }
  return { AND: and };
}

/** Channel rules: email needs an address and no unsubscribe; WhatsApp needs recorded opt-in. */
export function channelWhere(channel: CampaignChannel): Prisma.CustomerWhereInput {
  return channel === "EMAIL"
    ? { email: { not: null }, NOT: { email: "" }, emailUnsubscribedAt: null }
    : { whatsappOptIn: true, NOT: { phone: "" } };
}

export function audienceWhere(a: AudienceFilter, channel: CampaignChannel): Prisma.CustomerWhereInput {
  return { AND: [segmentWhere(a), channelWhere(channel)] };
}

export async function countAudience(a: AudienceFilter, channel: CampaignChannel) {
  const [matching, reachable] = await Promise.all([
    db.customer.count({ where: segmentWhere(a) }),
    db.customer.count({ where: audienceWhere(a, channel) }),
  ]);
  return { matching, reachable };
}

/** Headline reach for the Marketing page. */
export async function reachSummary() {
  const [total, email, unsubscribed, whatsapp] = await Promise.all([
    db.customer.count(),
    db.customer.count({ where: channelWhere("EMAIL") }),
    db.customer.count({ where: { emailUnsubscribedAt: { not: null } } }),
    db.customer.count({ where: channelWhere("WHATSAPP") }),
  ]);
  return { total, email, unsubscribed, whatsapp };
}
