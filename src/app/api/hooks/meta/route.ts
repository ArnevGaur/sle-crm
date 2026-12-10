import { after } from "next/server";
import { meta, metaWebhookReady, verifyMetaSignature } from "@/server/leads/meta";
import { processLeadEvent, recordLeadEvent } from "@/server/leads/intake";
import { safeEqual } from "@/server/leads/secrets";
import type { WaMessage } from "@/server/leads/whatsapp";

// Meta webhook for lead ads and WhatsApp. Callback URL https://<your-domain>/api/hooks/meta,
// verify token = META_VERIFY_TOKEN. Subscribe:
//   Page object → "leadgen"
//   WhatsApp Business Account object → "messages" and "smb_message_echoes"

/** Meta's one-time handshake when the webhook is saved. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (
    metaWebhookReady() &&
    params.get("hub.mode") === "subscribe" &&
    safeEqual(params.get("hub.verify_token") ?? "", meta.verifyToken)
  ) {
    return new Response(params.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

type LeadgenChange = {
  field?: string;
  value?: { leadgen_id?: string; page_id?: string; form_id?: string; ad_id?: string; created_time?: number };
};

type WhatsAppChange = {
  field?: string;
  value?: {
    metadata?: { display_phone_number?: string; phone_number_id?: string };
    contacts?: { wa_id?: string; profile?: { name?: string } }[];
    messages?: WaMessage[]; // "messages": from customers
    message_echoes?: WaMessage[]; // "smb_message_echoes": sent by SLE from the WhatsApp Business app
  };
};

export async function POST(request: Request) {
  if (!metaWebhookReady()) return new Response("Not configured", { status: 503 });
  const raw = await request.text();
  if (!verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"))) {
    return new Response("Invalid signature", { status: 401 });
  }

  let body: { object?: string; entry?: { id?: string; changes?: (LeadgenChange | WhatsAppChange)[] }[] };
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  // Store each lead first (durable), then fetch details after responding: Meta wants a fast 200.
  const stored: string[] = [];
  if (body.object === "whatsapp_business_account") {
    for (const entry of body.entry ?? []) {
      for (const change of (entry.changes ?? []) as WhatsAppChange[]) {
        const v = change.value;
        const businessPhone = v?.metadata?.display_phone_number ?? null;
        if (change.field === "messages") {
          for (const message of v?.messages ?? []) {
            const contactName = v?.contacts?.find((c) => c.wa_id === message.from)?.profile?.name ?? null;
            const id = await recordLeadEvent("WHATSAPP", message.id, { kind: "whatsapp-in", contactName, businessPhone, message });
            if (id) stored.push(id);
          }
        } else if (change.field === "smb_message_echoes") {
          for (const message of v?.message_echoes ?? []) {
            const id = await recordLeadEvent("WHATSAPP", `echo:${message.id}`, { kind: "whatsapp-echo", businessPhone, message });
            if (id) stored.push(id);
          }
        }
        // Delivery/read "statuses", history sync and contact sync are not needed for the CRM.
      }
    }
  }

  for (const entry of body.object === "page" ? (body.entry ?? []) : []) {
    for (const change of (entry.changes ?? []) as LeadgenChange[]) {
      const v = change.value;
      if (change.field !== "leadgen" || !v?.leadgen_id) continue;
      const pageId = v.page_id ?? entry.id ?? meta.pageId;
      const id = await recordLeadEvent("META", v.leadgen_id, {
        kind: "meta-webhook",
        leadgenId: v.leadgen_id,
        pageId,
        formId: v.form_id,
        adId: v.ad_id,
        createdTime: v.created_time,
      });
      if (id) stored.push(id);
    }
  }

  // In order, so a chat's messages land on the timeline in the order they were sent.
  after(async () => {
    for (const id of stored) await processLeadEvent(id).catch((e) => console.error("[leads] meta", e));
  });
  return Response.json({ received: stored.length });
}
