import "server-only";
import { createHmac } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { meta } from "@/server/leads/meta";

// ── Email (Resend) ──────────────────────────────────────────────────────────
//   RESEND_API_KEY   API key from resend.com (Sending access is enough).
//   MARKETING_FROM   Verified sender, e.g. "Soul Love & Earth <hello@updates.soullovenearth.in>".
// Off Vercel without a key, emails are written to ./.outbox instead of being sent (dry run).

export type EmailMode = "live" | "dry-run" | "off";

export function emailMode(): EmailMode {
  if (process.env.RESEND_API_KEY && process.env.MARKETING_FROM) return "live";
  return process.env.VERCEL ? "off" : "dry-run";
}

export type OutgoingEmail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string | null;
  unsubscribeUrl: string;
  oneClickUrl: string;
};
export type SendResult = { ok: true; id: string } | { ok: false; error: string };

/** Sends up to 100 emails in one request. Results line up with the input. */
export async function sendEmailBatch(emails: OutgoingEmail[], idempotencyKey: string): Promise<SendResult[]> {
  if (emails.length === 0) return [];
  const mode = emailMode();
  if (mode === "off") return emails.map(() => ({ ok: false, error: "Email sending isn't set up" }));
  if (mode === "dry-run") {
    const dir = path.join(process.cwd(), ".outbox");
    await mkdir(dir, { recursive: true });
    return Promise.all(
      emails.map(async (e, i) => {
        const id = `dry-${idempotencyKey}-${i}`;
        await writeFile(path.join(dir, `${id}.html`), `<!-- To: ${e.to} | Subject: ${e.subject} -->\n${e.html}`);
        return { ok: true as const, id };
      }),
    );
  }

  const payload = emails.map((e) => ({
    from: process.env.MARKETING_FROM,
    to: [e.to],
    subject: e.subject,
    html: e.html,
    text: e.text,
    ...(e.replyTo ? { reply_to: e.replyTo } : {}),
    headers: {
      // Lets Gmail and Apple Mail show their own Unsubscribe button (RFC 8058 one-click).
      "List-Unsubscribe": `<${e.oneClickUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  }));
  try {
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        // A retried batch (e.g. after a timeout) is not sent twice.
        "Idempotency-Key": idempotencyKey.slice(0, 256),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(30_000),
    });
    const json = (await res.json().catch(() => ({}))) as { data?: { id: string }[]; message?: string };
    if (!res.ok || !Array.isArray(json.data)) {
      const error = `Resend ${res.status}: ${json.message ?? "request failed"}`;
      return emails.map(() => ({ ok: false, error }));
    }
    return emails.map((_, i) => (json.data?.[i]?.id ? { ok: true, id: json.data[i].id } : { ok: false, error: "No message id returned" }));
  } catch (err) {
    const error = err instanceof Error ? err.message : "Network error";
    return emails.map(() => ({ ok: false, error }));
  }
}

// ── WhatsApp (Cloud API, approved templates) ────────────────────────────────
//   WA_PHONE_NUMBER_ID   The business number's ID (WhatsApp Manager → Phone numbers).
//   META_ACCESS_TOKEN    System-user token that also has whatsapp_business_messaging.
// Marketing messages to people who haven't messaged you in 24 hours must use a template
// that Meta has approved. Templates used here take one body variable: {{1}} = first name.

export const waApiReady = () => Boolean(process.env.WA_PHONE_NUMBER_ID && meta.accessToken && meta.appSecret);

export async function sendWaTemplate(to: string, template: string, language: string, firstName: string): Promise<SendResult> {
  const url = new URL(`https://graph.facebook.com/${meta.version}/${process.env.WA_PHONE_NUMBER_ID}/messages`);
  url.searchParams.set("appsecret_proof", createHmac("sha256", meta.appSecret).update(meta.accessToken).digest("hex"));
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${meta.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: template,
          language: { code: language || "en" },
          components: [{ type: "body", parameters: [{ type: "text", text: firstName }] }],
        },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
    if (!res.ok || !json.messages?.[0]?.id) return { ok: false, error: `WhatsApp ${res.status}: ${json.error?.message ?? "request failed"}` };
    return { ok: true, id: json.messages[0].id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}
