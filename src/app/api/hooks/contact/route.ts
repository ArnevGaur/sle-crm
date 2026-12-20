import { createHash } from "node:crypto";
import { after, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { processLeadEvent, recordLeadEvent } from "@/server/leads/intake";

// Browser-safe endpoint for the contact form on SLE's own website. Unlike /api/hooks/website
// it has no secret (anything in browser code is public), so it is locked down instead:
//   • only accepts requests whose Origin is in WEBSITE_ORIGINS (default: soullovenearth.in)
//   • a hidden "company" honeypot field and a minimum fill time catch simple bots
//   • at most 5 submissions per visitor (hashed IP) per 10 minutes
//   • strict field sizes; needs a name plus an email or phone
// Fields: name, email, phone, product, topic, message, page, plus the trap fields company and startedAt.
// A bot that fakes the Origin header can still get through, but only with valid-looking
// leads at a trickle; they land in Lead capture where they can be ignored.

const ORIGINS = (process.env.WEBSITE_ORIGINS || "https://soullovenearth.in,https://www.soullovenearth.in")
  .split(",")
  .map((o) => o.trim().replace(/\/$/, ""))
  .filter(Boolean);
const MAX_BODY = 16 * 1024;
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 10 * 60_000;

function cors(origin: string | null): Record<string, string> {
  if (!origin || !ORIGINS.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

const reply = (origin: string | null, body: unknown, status = 200) => Response.json(body, { status, headers: cors(origin) });

export function OPTIONS(request: NextRequest) {
  const origin = request.headers.get("origin");
  return new Response(null, { status: ORIGINS.includes(origin ?? "") ? 204 : 403, headers: cors(origin) });
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || !ORIGINS.includes(origin)) return reply(origin, { error: "Not allowed" }, 403);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return reply(origin, { error: "Too large" }, 413);

  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return reply(origin, { error: "Too large" }, 413);
    body = JSON.parse(raw);
    if (!body || typeof body !== "object") throw new Error();
  } catch {
    return reply(origin, { error: "Could not read the form" }, 400);
  }

  // Bots fill every field and submit instantly. Pretend success so they don't adapt.
  const startedAt = Number(body.startedAt);
  if (text(body.company, 200) || (startedAt && Date.now() - startedAt < 2000)) return reply(origin, { ok: true });

  const name = text(body.name, 120);
  const email = text(body.email, 200).toLowerCase();
  const phone = text(body.phone, 30);
  const product = text(body.product, 200);
  const topic = text(body.topic, 200);
  const message = text(body.message, 4000);
  if (!name) return reply(origin, { error: "Please enter your name" }, 422);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(origin, { error: "Please enter a valid email" }, 422);
  if (phone && phone.replace(/\D/g, "").length < 7) return reply(origin, { error: "Please enter a valid phone number" }, 422);
  if (!email && !phone) return reply(origin, { error: "Please enter your email or phone" }, 422);

  const ipRaw = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const ip = createHash("sha256").update(`${process.env.AUTH_SECRET ?? ""}:${ipRaw}`).digest("hex").slice(0, 32);
  const recent = await db.leadEvent.count({
    where: { provider: "WEBSITE", receivedAt: { gte: new Date(Date.now() - RATE_WINDOW_MS) }, payload: { path: ["ip"], equals: ip } },
  });
  if (recent >= RATE_LIMIT) return reply(origin, { error: "Too many messages. Please try again later." }, 429);

  const fields: [string, string][] = [["name", name]];
  if (email) fields.push(["email", email]);
  if (phone) fields.push(["phone", phone]);
  // The first product-like field becomes the enquiry's product; the topic is then kept on the enquiry as an extra answer.
  if (product) fields.push(["product", product]);
  if (topic) fields.push(["subject", topic]);
  if (message) fields.push(["message", message]);

  // The same message sent twice (double click, retry) is stored once.
  const externalId = `contact:${createHash("sha256").update(JSON.stringify(fields)).digest("hex")}`;
  const page = text(body.page, 200) || request.headers.get("referer")?.slice(0, 200) || null;
  const id = await recordLeadEvent("WEBSITE", externalId, { kind: "website", fields, page, ip });
  if (id) after(() => processLeadEvent(id).catch((e) => console.error("[leads] contact form", e)));
  return reply(origin, { ok: true });
}
