import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";
import { nextCode } from "@/lib/codes";
import { OPEN_STAGES } from "@/lib/labels";
import { normalizePhone } from "@/lib/validation";

// WhatsApp Business Platform (Cloud API) message, as delivered in the "messages" and
// "smb_message_echoes" webhook fields. Only the parts the CRM uses are typed.
export type WaMessage = {
  id: string;
  from?: string; // customer's number (inbound) or business number (echo)
  to?: string; // echoes only: the customer's number
  timestamp?: string; // unix seconds
  type?: string;
  text?: { body?: string };
  image?: { caption?: string };
  video?: { caption?: string };
  document?: { caption?: string; filename?: string };
  audio?: { voice?: boolean };
  sticker?: unknown;
  location?: { name?: string; address?: string; latitude?: number; longitude?: number };
  contacts?: { name?: { formatted_name?: string } }[];
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  reaction?: { emoji?: string };
  order?: { product_items?: { product_retailer_id?: string; quantity?: number; item_price?: number }[]; text?: string };
  referral?: { source_url?: string; source_type?: string; headline?: string; body?: string };
};

export type WaPayload =
  | { kind: "whatsapp-in"; contactName: string | null; businessPhone: string | null; message: WaMessage }
  | { kind: "whatsapp-echo"; businessPhone: string | null; message: WaMessage };

/** Turns any message type into one readable line for the timeline. Null = nothing worth logging. */
export function describeWaMessage(m: WaMessage): string | null {
  const withCaption = (label: string, caption?: string) => (caption ? `[${label}] ${caption}` : `[${label}]`);
  switch (m.type) {
    case "text": return m.text?.body?.trim() || null;
    case "image": return withCaption("Photo", m.image?.caption);
    case "video": return withCaption("Video", m.video?.caption);
    case "document": return withCaption(`Document${m.document?.filename ? `: ${m.document.filename}` : ""}`, m.document?.caption);
    case "audio": return m.audio?.voice ? "[Voice note]" : "[Audio]";
    case "sticker": return "[Sticker]";
    case "location": {
      const l = m.location;
      return `[Location] ${[l?.name, l?.address].filter(Boolean).join(", ") || `${l?.latitude}, ${l?.longitude}`}`;
    }
    case "contacts": return `[Contact card] ${m.contacts?.map((c) => c.name?.formatted_name).filter(Boolean).join(", ") ?? ""}`.trim();
    case "button": return m.button?.text ?? null;
    case "interactive": return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? null;
    case "order": {
      const items = m.order?.product_items ?? [];
      const lines = items.map((i) => `${i.quantity ?? 1} × ${i.product_retailer_id ?? "item"}${i.item_price ? ` @ ${i.item_price}` : ""}`);
      return `[Catalogue order] ${lines.join("; ")}${m.order?.text ? ` · ${m.order.text}` : ""}`;
    }
    case "reaction": return null; // emoji reactions would only clutter the timeline
    default: return null; // system / unsupported / ephemeral
  }
}

const at = (m: WaMessage) => (m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date());
const plusDigits = (n: string) => `+${n.replace(/\D/g, "")}`;

/** Messages in the same direction within this window are grouped into one timeline entry. */
const GROUP_WINDOW_MS = 30 * 60_000;
/** An open enquiry received within this window absorbs new chats. */
const OPEN_ENQUIRY_WINDOW_DAYS = 14;
/** A customer who chatted within this window is "mid-conversation": log only, no new enquiry. */
const CONVERSATION_GAP_DAYS = 3;

type Outcome = { status: "CREATED" | "MERGED" | "LOGGED" | "IGNORED"; customerId?: string; enquiryId?: string; note?: string };

/** Appends to the customer's latest WhatsApp entry if it's recent and from the same side, else adds a new one. */
async function logChat(tx: Tx, customerId: string, enquiryId: string | null, prefix: string, text: string, when: Date) {
  const last = await tx.interaction.findFirst({
    where: { customerId, type: "WHATSAPP" },
    orderBy: { occurredAt: "desc" },
    select: { id: true, summary: true, occurredAt: true, enquiryId: true },
  });
  if (
    last &&
    last.summary.startsWith(prefix) &&
    when.getTime() - last.occurredAt.getTime() < GROUP_WINDOW_MS &&
    when >= last.occurredAt &&
    last.summary.length < 3500
  ) {
    await tx.interaction.update({
      where: { id: last.id },
      data: { summary: `${last.summary}\n${text}`, occurredAt: when, enquiryId: last.enquiryId ?? enquiryId },
    });
    return;
  }
  await tx.interaction.create({
    data: { customerId, enquiryId, type: "WHATSAPP", summary: `${prefix}${text}`, occurredAt: when },
  });
}

async function touch(tx: Tx, customerId: string, when: Date) {
  await tx.customer.updateMany({
    where: { id: customerId, OR: [{ lastInteractionAt: null }, { lastInteractionAt: { lt: when } }] },
    data: { lastInteractionAt: when },
  });
}

async function findCustomerByPhone(tx: Tx, phone: string) {
  const norm = normalizePhone(phone);
  if (norm.length < 7) return null;
  return tx.customer.findFirst({ where: { phoneNormalized: norm }, orderBy: { createdAt: "asc" }, select: { id: true } });
}

async function openEnquiry(tx: Tx, customerId: string, when: Date) {
  return tx.enquiry.findFirst({
    where: {
      customerId,
      stage: { in: OPEN_STAGES },
      receivedAt: { gte: new Date(when.getTime() - OPEN_ENQUIRY_WINDOW_DAYS * 86400_000) },
    },
    orderBy: { receivedAt: "desc" },
    select: { id: true, code: true },
  });
}

export async function ingestWhatsApp(tx: Tx, payload: WaPayload, assigneeId: () => Promise<string | null>): Promise<Outcome> {
  const m = payload.message;
  const text = describeWaMessage(m);
  if (!text) return { status: "IGNORED", note: `Not logged (${m.type ?? "unknown"} message)` };
  const when = at(m);

  // ── A message SLE sent from the WhatsApp Business app (coexistence echo) ──
  if (payload.kind === "whatsapp-echo") {
    if (!m.to) return { status: "IGNORED", note: "Echo without recipient" };
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${normalizePhone(m.to)}))`;
    const customer = await findCustomerByPhone(tx, m.to);
    if (!customer) return { status: "IGNORED", note: "Reply to a number that isn't a CRM customer" };
    const open = await openEnquiry(tx, customer.id, when);
    await logChat(tx, customer.id, open?.id ?? null, "SLE: ", text, when);
    await touch(tx, customer.id, when);
    return { status: "LOGGED", customerId: customer.id, enquiryId: open?.id };
  }

  // ── A message from a customer ──
  const from = m.from ?? "";
  const norm = normalizePhone(from);
  if (norm.length < 7) return { status: "IGNORED", note: "No sender number" };
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${norm}))`;

  let customer = await findCustomerByPhone(tx, from);
  let isNew = false;
  if (!customer) {
    isNew = true;
    customer = await tx.customer.create({
      data: {
        code: await nextCode(tx, "customer"),
        name: payload.contactName?.trim().slice(0, 200) || plusDigits(from),
        phone: plusDigits(from),
        phoneNormalized: norm,
        source: "WHATSAPP",
      },
      select: { id: true },
    });
    await tx.interaction.create({
      data: { customerId: customer.id, type: "SYSTEM", summary: "Customer record created from a WhatsApp message", occurredAt: when },
    });
  }

  const open = isNew ? null : await openEnquiry(tx, customer.id, when);
  if (open) {
    await logChat(tx, customer.id, open.id, "Customer: ", text, when);
    await touch(tx, customer.id, when);
    return { status: "LOGGED", customerId: customer.id, enquiryId: open.id };
  }

  if (!isNew) {
    const recentChat = await tx.interaction.findFirst({
      where: {
        customerId: customer.id,
        type: "WHATSAPP",
        occurredAt: { gte: new Date(when.getTime() - CONVERSATION_GAP_DAYS * 86400_000) },
      },
      select: { id: true },
    });
    if (recentChat) {
      await logChat(tx, customer.id, null, "Customer: ", text, when);
      await touch(tx, customer.id, when);
      return { status: "LOGGED", customerId: customer.id, note: "Ongoing chat; no open enquiry" };
    }
  }

  // A new conversation: open an enquiry.
  const ad = m.referral;
  const via = ad
    ? `WhatsApp, from ${ad.source_type === "ad" ? "ad" : "post"}${ad.headline ? ` “${ad.headline}”` : ""}`
    : "WhatsApp";
  const firstLine = text.split("\n")[0].slice(0, 120);
  const description = [
    text,
    ad?.body ? `Ad text: ${ad.body}` : null,
    ad?.source_url ? `Ad link: ${ad.source_url}` : null,
    "",
    `Captured automatically from ${via}.`,
  ]
    .filter((l) => l !== null)
    .join("\n");
  const enquiry = await tx.enquiry.create({
    data: {
      code: await nextCode(tx, "enquiry"),
      customerId: customer.id,
      source: "WHATSAPP",
      receivedAt: when,
      productInterest: ad?.headline?.slice(0, 120) || (m.type === "text" ? firstLine : "WhatsApp enquiry"),
      description,
      stage: "NEW",
      assignedToId: await assigneeId(),
    },
    select: { id: true, code: true },
  });
  await tx.enquiryStageChange.create({
    data: { enquiryId: enquiry.id, toStage: "NEW", note: "Captured automatically", changedAt: when },
  });
  await tx.interaction.create({
    data: {
      customerId: customer.id,
      enquiryId: enquiry.id,
      type: "SYSTEM",
      summary: `Enquiry ${enquiry.code} captured automatically from ${via}`,
      occurredAt: when,
    },
  });
  await logChat(tx, customer.id, enquiry.id, "Customer: ", text, new Date(when.getTime() + 1));
  await tx.customer.updateMany({
    where: { id: customer.id, OR: [{ firstEnquiryAt: null }, { firstEnquiryAt: { gt: when } }] },
    data: { firstEnquiryAt: when } satisfies Prisma.CustomerUpdateManyMutationInput,
  });
  await touch(tx, customer.id, when);
  return { status: "CREATED", customerId: customer.id, enquiryId: enquiry.id };
}
