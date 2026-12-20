import "server-only";
import { Prisma } from "@/generated/prisma/client";
import type { LeadProvider } from "@/generated/prisma/enums";
import { db, type Tx } from "@/lib/db";
import { nextCode } from "@/lib/codes";
import { OPEN_STAGES, SOURCE_LABELS } from "@/lib/labels";
import { normalizePhone } from "@/lib/validation";
import { fetchFormName, fetchLead } from "./meta";
import { mapFields, normaliseMetaLead, type MetaLead, type NormalizedLead } from "./normalize";
import { ingestWhatsApp, type WaPayload } from "./whatsapp";

/** What gets stored in LeadEvent.payload, per kind of delivery. */
export type LeadPayload =
  | { kind: "meta-webhook"; leadgenId: string; pageId: string; formId?: string; adId?: string; createdTime?: number }
  | { kind: "meta-lead"; pageId: string; lead: MetaLead }
  | { kind: "website"; fields: [string, string][]; page?: string | null; ip?: string }
  | WaPayload;

const MAX_ATTEMPTS = 5;
const STUCK_AFTER_MS = 5 * 60_000;
/** A repeat lead from the same customer within this window is added to their open enquiry. */
const MERGE_WINDOW_DAYS = 14;

/**
 * Stores an incoming lead. Returns null when this (provider, externalId) was already
 * stored, which is how retried webhooks and repeat imports are de-duplicated.
 */
export async function recordLeadEvent(provider: LeadProvider, externalId: string, payload: LeadPayload): Promise<string | null> {
  try {
    const event = await db.leadEvent.create({
      data: { provider, externalId: externalId.slice(0, 200), payload: payload as Prisma.InputJsonValue },
      select: { id: true },
    });
    return event.id;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null;
    throw e;
  }
}

async function toLead(payload: Exclude<LeadPayload, WaPayload>, receivedAt: Date): Promise<NormalizedLead> {
  switch (payload.kind) {
    case "meta-webhook": {
      const lead = await fetchLead(payload.leadgenId, payload.pageId);
      return normaliseMetaLead(lead, await fetchFormName(lead.form_id ?? payload.formId, payload.pageId));
    }
    case "meta-lead":
      return normaliseMetaLead(payload.lead, await fetchFormName(payload.lead.form_id, payload.pageId));
    case "website":
      return {
        ...mapFields(payload.fields),
        source: "WEBSITE",
        receivedAt,
        via: payload.page ? `website form (${payload.page})` : "website form",
      };
  }
}

type Outcome = { status: "CREATED" | "MERGED" | "LOGGED" | "IGNORED"; customerId?: string; enquiryId?: string; note?: string };

/** Processes one stored event. Safe to call concurrently or repeatedly: only one caller claims it. */
export async function processLeadEvent(id: string): Promise<void> {
  const claimed = await db.leadEvent.updateMany({
    where: {
      id,
      attempts: { lt: MAX_ATTEMPTS },
      OR: [
        { status: { in: ["PENDING", "FAILED"] } },
        { status: "PROCESSING", updatedAt: { lt: new Date(Date.now() - STUCK_AFTER_MS) } },
      ],
    },
    data: { status: "PROCESSING", attempts: { increment: 1 } },
  });
  if (claimed.count === 0) return;

  const event = await db.leadEvent.findUniqueOrThrow({ where: { id } });
  try {
    const payload = event.payload as LeadPayload;
    let outcome: Outcome;
    if (payload.kind === "whatsapp-in" || payload.kind === "whatsapp-echo") {
      outcome = await db.$transaction((tx) => ingestWhatsApp(tx, payload, () => defaultAssignee(tx)));
    } else {
      const lead = await toLead(payload, event.receivedAt);
      outcome = await db.$transaction((tx) => ingest(tx, lead));
    }
    await db.leadEvent.update({
      where: { id },
      data: {
        status: outcome.status,
        customerId: outcome.customerId,
        enquiryId: outcome.enquiryId,
        error: outcome.note ?? null,
        processedAt: new Date(),
      },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`[leads] event ${id} failed:`, message);
    await db.leadEvent.update({ where: { id }, data: { status: "FAILED", error: message.slice(0, 1000) } });
  }
}

/** Processes events that are waiting or failed (with attempts left). Used by the cron job and the admin button. */
export async function processPendingLeads(limit = 25): Promise<number> {
  const due = await db.leadEvent.findMany({
    where: {
      attempts: { lt: MAX_ATTEMPTS },
      OR: [
        { status: { in: ["PENDING", "FAILED"] } },
        { status: "PROCESSING", updatedAt: { lt: new Date(Date.now() - STUCK_AFTER_MS) } },
      ],
    },
    orderBy: { receivedAt: "asc" },
    take: limit,
    select: { id: true },
  });
  for (const { id } of due) await processLeadEvent(id);
  return due.length;
}

async function defaultAssignee(tx: Tx): Promise<string | null> {
  const email = process.env.LEAD_ASSIGNEE_EMAIL?.trim().toLowerCase();
  if (!email) return null;
  const user = await tx.user.findFirst({ where: { email, active: true }, select: { id: true } });
  return user?.id ?? null;
}

function describe(lead: NormalizedLead): string {
  const lines: string[] = [];
  if (lead.message) lines.push(lead.message);
  for (const [label, value] of lead.extra) lines.push(`${label}: ${value}`);
  if (lines.length) lines.push("");
  lines.push(`Captured automatically from ${lead.via}.`);
  return lines.join("\n");
}

async function ingest(tx: Tx, lead: NormalizedLead): Promise<Outcome> {
  const phoneNorm = lead.phone ? normalizePhone(lead.phone) : "";
  const hasPhone = phoneNorm.length >= 7;
  if (!hasPhone && !lead.email) return { status: "IGNORED", note: "No phone number or email on the lead." };

  // Serialise intake per phone/email so two simultaneous leads from one person can't create two customers.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${hasPhone ? phoneNorm : lead.email}))`;

  const match: Prisma.CustomerWhereInput[] = [];
  if (hasPhone) match.push({ phoneNormalized: phoneNorm });
  if (lead.email) match.push({ email: { equals: lead.email, mode: "insensitive" } });
  let customer = await tx.customer.findFirst({
    where: { OR: match },
    orderBy: { createdAt: "asc" },
    select: { id: true, email: true, city: true, phoneNormalized: true },
  });
  const at = lead.receivedAt;

  if (customer) {
    // Fill gaps only; never overwrite what staff have entered.
    const patch: Prisma.CustomerUpdateInput = {};
    if (!customer.email && lead.email) patch.email = lead.email;
    if (!customer.city && lead.city) patch.city = lead.city;
    if (!customer.phoneNormalized && hasPhone) Object.assign(patch, { phone: lead.phone, phoneNormalized: phoneNorm });
    if (Object.keys(patch).length) await tx.customer.update({ where: { id: customer.id }, data: patch });
  } else {
    customer = await tx.customer.create({
      data: {
        code: await nextCode(tx, "customer"),
        name: lead.name ?? lead.email ?? lead.phone ?? "Unknown",
        phone: hasPhone ? lead.phone! : "",
        phoneNormalized: hasPhone ? phoneNorm : "",
        email: lead.email,
        city: lead.city,
        source: lead.source,
      },
      select: { id: true, email: true, city: true, phoneNormalized: true },
    });
    await tx.interaction.create({
      data: { customerId: customer.id, type: "SYSTEM", summary: `Customer record created from ${lead.via}`, occurredAt: at },
    });
  }

  const open = await tx.enquiry.findFirst({
    where: {
      customerId: customer.id,
      stage: { in: OPEN_STAGES },
      receivedAt: { gte: new Date(at.getTime() - MERGE_WINDOW_DAYS * 86400_000) },
    },
    orderBy: { receivedAt: "desc" },
    select: { id: true, code: true },
  });

  if (open) {
    await tx.interaction.create({
      data: {
        customerId: customer.id,
        enquiryId: open.id,
        type: "SYSTEM",
        summary: `Enquired again via ${lead.via}${lead.message ? `: ${lead.message.slice(0, 300)}` : ""}`,
        occurredAt: at,
      },
    });
    await touch(tx, customer.id, at);
    return { status: "MERGED", customerId: customer.id, enquiryId: open.id, note: `Added to open enquiry ${open.code}` };
  }

  const productInterest =
    lead.productInterest ?? (lead.message ? lead.message.split("\n")[0].slice(0, 120) : `${SOURCE_LABELS[lead.source]} lead`);
  const enquiry = await tx.enquiry.create({
    data: {
      code: await nextCode(tx, "enquiry"),
      customerId: customer.id,
      source: lead.source,
      receivedAt: at,
      productInterest,
      description: describe(lead),
      stage: "NEW",
      assignedToId: await defaultAssignee(tx),
    },
    select: { id: true, code: true },
  });
  await tx.enquiryStageChange.create({
    data: { enquiryId: enquiry.id, toStage: "NEW", note: "Captured automatically", changedAt: at },
  });
  await tx.interaction.create({
    data: {
      customerId: customer.id,
      enquiryId: enquiry.id,
      type: "SYSTEM",
      summary: `Enquiry ${enquiry.code} captured automatically from ${lead.via}: ${productInterest}`,
      occurredAt: at,
    },
  });
  await tx.customer.updateMany({
    where: { id: customer.id, OR: [{ firstEnquiryAt: null }, { firstEnquiryAt: { gt: at } }] },
    data: { firstEnquiryAt: at },
  });
  await touch(tx, customer.id, at);
  return { status: "CREATED", customerId: customer.id, enquiryId: enquiry.id };
}

async function touch(tx: Tx, customerId: string, at: Date) {
  await tx.customer.updateMany({
    where: { id: customerId, OR: [{ lastInteractionAt: null }, { lastInteractionAt: { lt: at } }] },
    data: { lastInteractionAt: at },
  });
}
