"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { AuthError, requireActionUser, type CurrentUser } from "@/lib/auth";
import type { Permission } from "@/lib/permissions";
import { nextCode } from "@/lib/codes";
import { formatAddress } from "@/lib/address";
import { campaignSchema, formToObject, invalid, type FormState } from "@/lib/validation";
import { firstName, parseAudience, personalise, renderEmailHtml, renderEmailText, waNumber, type EmailParts } from "@/lib/marketing";
import { getCompanySettings } from "@/server/settings";
import { audienceWhere } from "@/server/marketing/audience";
import { emailMode, sendEmailBatch, sendWaTemplate, waApiReady, type OutgoingEmail } from "@/server/marketing/senders";

type Result = { error?: string; ok?: boolean; message?: string };

async function actor(permission: Permission): Promise<CurrentUser | Result> {
  try {
    return await requireActionUser(permission);
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
}
const isUser = (u: CurrentUser | Result): u is CurrentUser => "id" in u;

async function origin() {
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
}

// Sending runs inside the request; stop starting new batches well before the function limit
// (maxDuration on the campaign page). Anything left stays Pending and "Resume sending" picks it up.
const SEND_BUDGET_MS = 45_000;
const BATCH = 100;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ── Drafts ──────────────────────────────────────────────────────────────────

export async function saveCampaignAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await actor("campaign:manage");
  if (!isUser(user)) return { error: user.error };
  const values = formToObject(formData);
  const parsed = campaignSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  const v = parsed.data;
  let audience;
  try {
    audience = parseAudience(JSON.parse(v.audience));
  } catch {
    return { error: "The audience couldn't be read. Try again.", values };
  }
  const data = {
    name: v.name,
    channel: v.channel,
    audience,
    subject: v.channel === "EMAIL" ? v.subject : null,
    body: v.body,
    ctaLabel: v.channel === "EMAIL" ? v.ctaLabel : null,
    ctaUrl: v.channel === "EMAIL" ? v.ctaUrl : null,
    waTemplate: v.channel === "WHATSAPP" ? v.waTemplate : null,
    waLanguage: v.channel === "WHATSAPP" ? v.waLanguage || (v.waTemplate ? "en" : null) : null,
  };

  const id = values.id;
  if (id) {
    const res = await db.campaign.updateMany({ where: { id, status: "DRAFT" }, data });
    if (res.count === 0) return { error: "This campaign has already started, so it can't be edited.", values };
    redirect(`/marketing/${id}`);
  }
  const created = await db.$transaction(async (tx) =>
    tx.campaign.create({ data: { ...data, code: await nextCode(tx, "campaign"), createdById: user.id } }),
  );
  redirect(`/marketing/${created.id}`);
}

export async function deleteCampaignAction(id: string): Promise<Result> {
  const user = await actor("campaign:manage");
  if (!isUser(user)) return user;
  const res = await db.campaign.deleteMany({ where: { id, status: "DRAFT" } });
  if (res.count === 0) return { error: "Only drafts can be deleted." };
  redirect("/marketing");
}

// ── Email ───────────────────────────────────────────────────────────────────

async function emailContext() {
  const [company, base] = await Promise.all([getCompanySettings(), origin()]);
  return {
    base,
    replyTo: company.email,
    company: {
      name: company.name,
      address: formatAddress({ addressLine: company.addressLine, city: company.city, state: company.state, pincode: company.pincode }) || null,
      website: company.website,
    },
  };
}

function buildEmail(
  c: { subject: string | null; body: string; ctaLabel: string | null; ctaUrl: string | null },
  customer: { name: string },
  to: string,
  token: string,
  ctx: Awaited<ReturnType<typeof emailContext>>,
): OutgoingEmail {
  const parts: EmailParts = {
    subject: personalise(c.subject ?? "", customer),
    body: personalise(c.body, customer),
    ctaLabel: c.ctaLabel,
    ctaUrl: c.ctaUrl,
    logoUrl: `${ctx.base}/sle-mark.png`,
    company: ctx.company,
    unsubscribeUrl: `${ctx.base}/u/${token}`,
  };
  return {
    to,
    subject: parts.subject,
    html: renderEmailHtml(parts),
    text: renderEmailText(parts),
    replyTo: ctx.replyTo,
    unsubscribeUrl: parts.unsubscribeUrl,
    oneClickUrl: `${ctx.base}/api/hooks/unsubscribe?t=${token}`,
  };
}

export async function sendTestEmailAction(id: string): Promise<Result> {
  const user = await actor("campaign:manage");
  if (!isUser(user)) return user;
  const c = await db.campaign.findUnique({ where: { id } });
  if (!c || c.channel !== "EMAIL") return { error: "Campaign not found." };
  if (emailMode() === "off") return { error: "Email sending isn't set up yet. Add the Resend key first." };
  if (!/@/.test(user.email)) return { error: "Your login has no email address to send the test to." };
  const email = buildEmail(c, { name: user.name }, user.email, "test", await emailContext());
  const [res] = await sendEmailBatch([{ ...email, subject: `[Test] ${email.subject}` }], `test-${c.id}-${Date.now()}`);
  if (!res.ok) return { error: res.error };
  return { ok: true, message: emailMode() === "dry-run" ? "Test saved to the .outbox folder (dry run)" : `Test sent to ${user.email}` };
}

/** Sends pending emails in batches until done or the time budget runs out. */
async function sendPendingEmails(campaignId: string, user: CurrentUser) {
  const started = Date.now();
  const c = await db.campaign.findUniqueOrThrow({ where: { id: campaignId } });
  const ctx = await emailContext();
  let sent = 0;
  let failed = 0;

  while (Date.now() - started < SEND_BUDGET_MS) {
    const batch = await db.campaignRecipient.findMany({
      where: { campaignId, status: "PENDING" },
      orderBy: { id: "asc" },
      take: BATCH,
      include: { customer: { select: { id: true, name: true, marketingToken: true, emailUnsubscribedAt: true } } },
    });
    if (batch.length === 0) break;

    // Someone may have unsubscribed since the list was fixed.
    const gone = batch.filter((r) => r.customer.emailUnsubscribedAt || !r.customer.marketingToken);
    if (gone.length) {
      await db.campaignRecipient.updateMany({ where: { id: { in: gone.map((r) => r.id) } }, data: { status: "SKIPPED", error: "Unsubscribed" } });
    }
    const live = batch.filter((r) => !gone.includes(r));
    if (live.length === 0) continue;

    const results = await sendEmailBatch(
      live.map((r) => buildEmail(c, r.customer, r.address, r.customer.marketingToken!, ctx)),
      `${campaignId}-${live[0].id}-${live.length}`,
    );
    const now = new Date();
    await db.$transaction([
      ...live.map((r, i) => {
        const res = results[i];
        return db.campaignRecipient.update({
          where: { id: r.id },
          data: res.ok ? { status: "SENT", sentAt: now, sentById: user.id, providerId: res.id, error: null } : { status: "FAILED", error: res.error.slice(0, 300) },
        });
      }),
      db.interaction.createMany({
        data: live
          .filter((_, i) => results[i].ok)
          .map((r) => ({ customerId: r.customerId, type: "EMAIL" as const, summary: `Marketing email “${c.name}” (${c.code}) sent`, userId: user.id, occurredAt: now })),
      }),
    ]);
    sent += results.filter((r) => r.ok).length;
    failed += results.filter((r) => !r.ok).length;
    // Every result failing the same way (bad key, unverified domain) won't fix itself on the next batch.
    if (results.every((r) => !r.ok)) break;
    await sleep(600); // Resend allows about 2 requests a second
  }

  const remaining = await finishIfDone(campaignId);
  return { sent, failed, remaining };
}

async function finishIfDone(campaignId: string) {
  const remaining = await db.campaignRecipient.count({ where: { campaignId, status: "PENDING" } });
  if (remaining === 0) {
    await db.campaign.updateMany({ where: { id: campaignId, status: "SENDING" }, data: { status: "SENT", completedAt: new Date() } });
  }
  return remaining;
}

// ── Start ───────────────────────────────────────────────────────────────────

/** Fixes the recipient list (so later edits to customers don't change who it went to) and starts sending. */
export async function startCampaignAction(id: string): Promise<Result> {
  const user = await actor("campaign:manage");
  if (!isUser(user)) return user;
  const c = await db.campaign.findUnique({ where: { id } });
  if (!c) return { error: "Campaign not found." };
  if (c.status !== "DRAFT") return { error: "This campaign has already started." };
  if (c.channel === "EMAIL" && emailMode() === "off") return { error: "Email sending isn't set up yet. Add the Resend key first." };

  const customers = await db.customer.findMany({
    where: audienceWhere(parseAudience(c.audience), c.channel),
    select: { id: true, email: true, phone: true, country: true, marketingToken: true },
  });
  if (customers.length === 0) return { error: "Nobody in this audience can be reached on this channel." };

  // Unsubscribe links need a token per customer; create the missing ones in one statement.
  const needToken = c.channel === "EMAIL" ? customers.filter((x) => !x.marketingToken) : [];
  const ids = needToken.map((x) => x.id);
  const tokens = needToken.map(() => randomBytes(18).toString("base64url"));

  const started = await db.$transaction(async (tx) => {
    const res = await tx.campaign.updateMany({ where: { id, status: "DRAFT" }, data: { status: "SENDING", startedAt: new Date() } });
    if (res.count === 0) return false;
    if (ids.length) {
      await tx.$executeRaw`UPDATE "Customer" AS c SET "marketingToken" = v.t FROM unnest(${ids}::text[], ${tokens}::text[]) AS v(id, t) WHERE c.id = v.id AND c."marketingToken" IS NULL`;
    }
    await tx.campaignRecipient.createMany({
      skipDuplicates: true,
      data: customers.map((x) => {
        if (c.channel === "EMAIL") return { campaignId: id, customerId: x.id, address: x.email!.trim() };
        const number = waNumber(x.phone, x.country);
        return number
          ? { campaignId: id, customerId: x.id, address: number }
          : { campaignId: id, customerId: x.id, address: x.phone, status: "SKIPPED" as const, error: "Not a valid WhatsApp number" };
      }),
    });
    return true;
  });
  if (!started) return { error: "This campaign has already started." };

  if (c.channel === "WHATSAPP") {
    await finishIfDone(id);
    refresh();
    return { ok: true, message: `${customers.length} people ready in the WhatsApp queue` };
  }
  const r = await sendPendingEmails(id, user);
  refresh();
  return { ok: true, message: sendSummary(r) };
}

function sendSummary(r: { sent: number; failed: number; remaining: number }) {
  const parts = [`${r.sent} sent`];
  if (r.failed) parts.push(`${r.failed} failed`);
  if (r.remaining) parts.push(`${r.remaining} still to send, press Resume`);
  return parts.join(", ");
}

export async function resumeEmailAction(id: string, retryFailed = false): Promise<Result> {
  const user = await actor("campaign:manage");
  if (!isUser(user)) return user;
  const c = await db.campaign.findUnique({ where: { id }, select: { channel: true, status: true } });
  if (!c || c.channel !== "EMAIL" || c.status === "DRAFT") return { error: "Nothing to resume." };
  if (retryFailed) {
    await db.campaignRecipient.updateMany({ where: { campaignId: id, status: "FAILED" }, data: { status: "PENDING", error: null } });
    await db.campaign.update({ where: { id }, data: { status: "SENDING", completedAt: null } });
  }
  const r = await sendPendingEmails(id, user);
  refresh();
  return { ok: true, message: sendSummary(r) };
}

// ── WhatsApp ────────────────────────────────────────────────────────────────

/** Click-to-send queue: staff opened WhatsApp with the message (SENT) or passed on this person (SKIPPED). */
export async function markWhatsappAction(recipientId: string, outcome: "SENT" | "SKIPPED"): Promise<Result> {
  const user = await actor("campaign:whatsapp");
  if (!isUser(user)) return user;
  const r = await db.campaignRecipient.findUnique({ where: { id: recipientId }, include: { campaign: { select: { id: true, name: true, code: true, channel: true } } } });
  if (!r || r.campaign.channel !== "WHATSAPP") return { error: "Not found." };
  const now = new Date();
  const updated = await db.campaignRecipient.updateMany({
    where: { id: recipientId, status: "PENDING" },
    data: { status: outcome, sentAt: outcome === "SENT" ? now : null, sentById: user.id },
  });
  if (updated.count && outcome === "SENT") {
    await db.interaction.create({
      data: { customerId: r.customerId, type: "WHATSAPP", summary: `WhatsApp campaign “${r.campaign.name}” (${r.campaign.code}) sent`, userId: user.id, occurredAt: now },
    });
  }
  await finishIfDone(r.campaign.id);
  refresh();
  return { ok: true };
}

/** Puts a skipped person back in the queue. */
export async function requeueWhatsappAction(recipientId: string): Promise<Result> {
  const user = await actor("campaign:whatsapp");
  if (!isUser(user)) return user;
  const r = await db.campaignRecipient.findUnique({ where: { id: recipientId }, select: { campaignId: true, status: true, error: true } });
  if (!r || r.status !== "SKIPPED" || r.error) return { error: "Only people you skipped can go back in the queue." };
  await db.$transaction([
    db.campaignRecipient.update({ where: { id: recipientId }, data: { status: "PENDING", sentById: null } }),
    db.campaign.update({ where: { id: r.campaignId }, data: { status: "SENDING", completedAt: null } }),
  ]);
  refresh();
  return { ok: true };
}

/** Automatic sending through the WhatsApp Cloud API with an approved template. */
export async function sendWhatsappApiAction(id: string): Promise<Result> {
  const user = await actor("campaign:manage");
  if (!isUser(user)) return user;
  const c = await db.campaign.findUnique({ where: { id } });
  if (!c || c.channel !== "WHATSAPP" || c.status !== "SENDING") return { error: "Start the campaign first." };
  if (!waApiReady()) return { error: "Automatic WhatsApp sending isn't connected yet." };
  if (!c.waTemplate) return { error: "Add the name of a Meta-approved template to this campaign first." };

  const started = Date.now();
  let sent = 0;
  let failed = 0;
  while (Date.now() - started < SEND_BUDGET_MS) {
    const batch = await db.campaignRecipient.findMany({
      where: { campaignId: id, status: "PENDING" },
      orderBy: { id: "asc" },
      take: 10,
      include: { customer: { select: { name: true } } },
    });
    if (batch.length === 0) break;
    const results = await Promise.all(batch.map((r) => sendWaTemplate(r.address, c.waTemplate!, c.waLanguage ?? "en", firstName(r.customer.name))));
    const now = new Date();
    await db.$transaction([
      ...batch.map((r, i) => {
        const res = results[i];
        return db.campaignRecipient.update({
          where: { id: r.id },
          data: res.ok ? { status: "SENT", sentAt: now, sentById: user.id, providerId: res.id, error: null } : { status: "FAILED", error: res.error.slice(0, 300) },
        });
      }),
      db.interaction.createMany({
        data: batch
          .filter((_, i) => results[i].ok)
          .map((r) => ({ customerId: r.customerId, type: "WHATSAPP" as const, summary: `WhatsApp campaign “${c.name}” (${c.code}) sent automatically`, userId: user.id, occurredAt: now })),
      }),
    ]);
    sent += results.filter((r) => r.ok).length;
    failed += results.filter((r) => !r.ok).length;
    if (results.every((r) => !r.ok)) break;
  }
  const remaining = await finishIfDone(id);
  refresh();
  return { ok: true, message: sendSummary({ sent, failed, remaining }) };
}
