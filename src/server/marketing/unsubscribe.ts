import "server-only";
import { db } from "@/lib/db";

const valid = (token: string) => /^[\w-]{20,40}$/.test(token);

export async function customerByMarketingToken(token: string) {
  if (!valid(token)) return null;
  return db.customer.findUnique({ where: { marketingToken: token }, select: { id: true, name: true, email: true, emailUnsubscribedAt: true } });
}

/** Stops all campaign emails to this customer. Safe to call twice. */
export async function unsubscribe(token: string): Promise<boolean> {
  const c = await customerByMarketingToken(token);
  if (!c) return false;
  if (c.emailUnsubscribedAt) return true;
  const now = new Date();
  await db.$transaction([
    db.customer.update({ where: { id: c.id }, data: { emailUnsubscribedAt: now, emailOptIn: false } }),
    db.interaction.create({ data: { customerId: c.id, type: "SYSTEM", summary: "Unsubscribed from marketing emails", occurredAt: now } }),
  ]);
  return true;
}

export async function resubscribe(token: string): Promise<boolean> {
  const c = await customerByMarketingToken(token);
  if (!c) return false;
  if (!c.emailUnsubscribedAt) return true;
  await db.$transaction([
    db.customer.update({ where: { id: c.id }, data: { emailUnsubscribedAt: null, emailOptIn: true } }),
    db.interaction.create({ data: { customerId: c.id, type: "SYSTEM", summary: "Subscribed to marketing emails again" } }),
  ]);
  return true;
}
