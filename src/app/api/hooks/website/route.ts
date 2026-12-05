import { createHash } from "node:crypto";
import { after } from "next/server";
import { flattenBody } from "@/server/leads/normalize";
import { processLeadEvent, recordLeadEvent } from "@/server/leads/intake";
import { presentedSecret, safeEqual } from "@/server/leads/secrets";

// Website / WordPress form submissions. Point the form plugin's webhook at
//   POST https://<your-domain>/api/hooks/website
// with header "Authorization: Bearer <LEAD_FORM_SECRET>" (or ?key=<LEAD_FORM_SECRET> if the
// plugin can't set headers). Accepts JSON, url-encoded or multipart bodies.
// Call it from the website's server (plugin/Zapier), never from browser JavaScript, or the secret leaks.

const MAX_BODY = 64 * 1024;

export async function POST(request: Request) {
  const secret = process.env.LEAD_FORM_SECRET ?? "";
  if (!secret) return new Response("Not configured", { status: 503 });
  if (!safeEqual(presentedSecret(request), secret)) return new Response("Unauthorized", { status: 401 });

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY) return new Response("Too large", { status: 413 });

  const type = request.headers.get("content-type") ?? "";
  let pairs: [string, unknown][];
  try {
    if (type.includes("application/json")) {
      const text = await request.text();
      if (text.length > MAX_BODY) return new Response("Too large", { status: 413 });
      pairs = flattenBody(JSON.parse(text));
    } else {
      const form = await request.formData();
      pairs = [...form.entries()].filter(([, v]) => typeof v === "string").map(([k, v]) => [k, v as string]);
    }
  } catch {
    return Response.json({ error: "Could not read the form data" }, { status: 400 });
  }

  const fields: [string, string][] = pairs
    .filter(([, v]) => Array.isArray(v) || ["string", "number", "boolean"].includes(typeof v))
    .map(([k, v]) => [k.slice(0, 100), (Array.isArray(v) ? v.join(", ") : String(v)).slice(0, 2000)]);
  if (fields.length === 0) return Response.json({ error: "Empty submission" }, { status: 400 });

  // Use the plugin's own entry ID when it sends one; otherwise identical resubmissions share a hash.
  const explicitId = fields.find(([k]) => /^(entry_?id|submission_?id|id)$/i.test(k))?.[1];
  const externalId = explicitId
    ? `id:${explicitId}`
    : `sha:${createHash("sha256").update(JSON.stringify(fields)).digest("hex")}`;
  const page = request.headers.get("referer") ?? new URL(request.url).searchParams.get("form");

  const id = await recordLeadEvent("WEBSITE", externalId, { kind: "website", fields, page: page?.slice(0, 200) ?? null });
  if (id) after(() => processLeadEvent(id).catch((e) => console.error("[leads] website", e)));
  return Response.json({ ok: true, duplicate: id === null });
}
