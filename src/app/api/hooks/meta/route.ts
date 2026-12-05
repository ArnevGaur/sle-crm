import { after } from "next/server";
import { meta, metaWebhookReady, verifyMetaSignature } from "@/server/leads/meta";
import { processLeadEvent, recordLeadEvent } from "@/server/leads/intake";
import { safeEqual } from "@/server/leads/secrets";

// Meta lead ads webhook. Configure in the Meta app: Webhooks → Page → callback URL
// https://<your-domain>/api/hooks/meta, verify token = META_VERIFY_TOKEN, subscribe to "leadgen".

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

export async function POST(request: Request) {
  if (!metaWebhookReady()) return new Response("Not configured", { status: 503 });
  const raw = await request.text();
  if (!verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"))) {
    return new Response("Invalid signature", { status: 401 });
  }

  let body: { object?: string; entry?: { id?: string; changes?: LeadgenChange[] }[] };
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  // Store each lead first (durable), then fetch details after responding: Meta wants a fast 200.
  const stored: string[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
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

  after(async () => {
    for (const id of stored) await processLeadEvent(id).catch((e) => console.error("[leads] meta", e));
  });
  return Response.json({ received: stored.length });
}
