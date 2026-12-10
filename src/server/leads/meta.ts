import "server-only";
import { createHmac } from "node:crypto";
import { safeEqual } from "./secrets";
import type { MetaLead } from "./normalize";

// Configuration lives only in environment variables (Vercel → Settings → Environment Variables).
//   META_APP_SECRET     App secret (Meta app → App settings → Basic). Verifies webhook signatures.
//   META_VERIFY_TOKEN   Any random string you choose; pasted into the Meta webhook setup screen.
//   META_ACCESS_TOKEN   System-user token with leads_retrieval, pages_manage_metadata,
//                       pages_show_list, pages_read_engagement, business_management.
//   META_PAGE_ID        The Facebook Page the lead forms belong to.
//   META_GRAPH_VERSION  Optional, e.g. "v24.0".
//   META_APP_ID         App ID (App settings → Basic). Needed for the "Connect WhatsApp" button.
//   META_WA_CONFIG_ID   Embedded Signup configuration ID (Facebook Login for Business → Configurations).
export const meta = {
  appSecret: process.env.META_APP_SECRET ?? "",
  verifyToken: process.env.META_VERIFY_TOKEN ?? "",
  accessToken: process.env.META_ACCESS_TOKEN ?? "",
  pageId: process.env.META_PAGE_ID ?? "",
  version: process.env.META_GRAPH_VERSION || "v24.0",
  appId: process.env.META_APP_ID ?? "",
  waConfigId: process.env.META_WA_CONFIG_ID ?? "",
};

export const whatsappSignupReady = () => Boolean(meta.appSecret && meta.appId && meta.waConfigId);

export const metaWebhookReady = () => Boolean(meta.appSecret && meta.verifyToken);
export const metaApiReady = () => Boolean(meta.appSecret && meta.accessToken);

/** Checks Meta's X-Hub-Signature-256 header against the raw request body. */
export function verifyMetaSignature(rawBody: string, header: string | null): boolean {
  if (!meta.appSecret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", meta.appSecret).update(rawBody, "utf8").digest("hex");
  return safeEqual(header.slice(7), expected);
}

export class MetaApiError extends Error {}

export async function graph<T>(path: string, token: string, init?: { method?: "GET" | "POST"; params?: Record<string, string> }): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${meta.version}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(init?.params ?? {})) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token);
  // Proves the call comes from our app; required when "Require App Secret" is on.
  url.searchParams.set("appsecret_proof", createHmac("sha256", meta.appSecret).update(token).digest("hex"));
  const res = await fetch(url, { method: init?.method ?? "GET", signal: AbortSignal.timeout(15000) });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
  if (!res.ok || json.error) {
    throw new MetaApiError(`Meta API ${res.status}: ${json.error?.message ?? "request failed"}`);
  }
  return json;
}

const pageTokens = new Map<string, { token: string; name: string; at: number }>();

/** Exchanges the system-user token for the Page's own token (cached for 30 minutes). */
export async function getPage(pageId: string): Promise<{ token: string; name: string }> {
  if (!metaApiReady()) throw new MetaApiError("META_APP_SECRET / META_ACCESS_TOKEN are not set");
  const hit = pageTokens.get(pageId);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit;
  const page = await graph<{ access_token?: string; name?: string }>(pageId, meta.accessToken, {
    params: { fields: "access_token,name" },
  });
  if (!page.access_token) throw new MetaApiError("The token can't access this Page. Assign the Page to the system user.");
  const entry = { token: page.access_token, name: page.name ?? pageId, at: Date.now() };
  pageTokens.set(pageId, entry);
  return entry;
}

const LEAD_FIELDS = "id,created_time,field_data,form_id,ad_name,campaign_name,platform,is_organic";

export async function fetchLead(leadId: string, pageId: string): Promise<MetaLead> {
  const { token } = await getPage(pageId);
  return graph<MetaLead>(leadId, token, { params: { fields: LEAD_FIELDS } });
}

const formNames = new Map<string, string | null>();

export async function fetchFormName(formId: string | undefined, pageId: string): Promise<string | null> {
  if (!formId) return null;
  if (formNames.has(formId)) return formNames.get(formId)!;
  try {
    const { token } = await getPage(pageId);
    const form = await graph<{ name?: string }>(formId, token, { params: { fields: "name" } });
    formNames.set(formId, form.name ?? null);
    return form.name ?? null;
  } catch {
    return null; // the form name is only a label; never fail a lead over it
  }
}

/** Subscribes our app to the Page's "leadgen" webhook. Safe to call repeatedly. */
export async function subscribePage(pageId: string): Promise<string> {
  const { token, name } = await getPage(pageId);
  await graph(`${pageId}/subscribed_apps`, token, { method: "POST", params: { subscribed_fields: "leadgen" } });
  return name;
}

export async function pageSubscriptionStatus(pageId: string): Promise<{ pageName: string; subscribed: boolean }> {
  const { token, name } = await getPage(pageId);
  const res = await graph<{ data?: { subscribed_fields?: string[] }[] }>(`${pageId}/subscribed_apps`, token);
  return { pageName: name, subscribed: (res.data ?? []).some((a) => a.subscribed_fields?.includes("leadgen")) };
}

/** Lists leads created since `since` across all of the Page's lead forms (for catch-up imports). */
export async function listRecentLeads(pageId: string, since: Date): Promise<MetaLead[]> {
  const { token } = await getPage(pageId);
  const forms = await graph<{ data?: { id: string }[] }>(`${pageId}/leadgen_forms`, token, {
    params: { fields: "id", limit: "100" },
  });
  const filtering = JSON.stringify([{ field: "time_created", operator: "GREATER_THAN", value: Math.floor(since.getTime() / 1000) }]);
  const leads: MetaLead[] = [];
  for (const form of forms.data ?? []) {
    let after: string | undefined;
    for (let page = 0; page < 10; page++) {
      const res = await graph<{ data?: MetaLead[]; paging?: { cursors?: { after?: string }; next?: string } }>(
        `${form.id}/leads`,
        token,
        { params: { fields: LEAD_FIELDS, filtering, limit: "100", ...(after ? { after } : {}) } },
      );
      for (const lead of res.data ?? []) leads.push({ ...lead, form_id: lead.form_id ?? form.id });
      after = res.paging?.next ? res.paging.cursors?.after : undefined;
      if (!after) break;
    }
  }
  return leads;
}

/** Exchanges the Embedded Signup code for a business token (used once, never stored). */
export async function exchangeSignupCode(code: string): Promise<string> {
  const url = new URL(`https://graph.facebook.com/${meta.version}/oauth/access_token`);
  url.searchParams.set("client_id", meta.appId);
  url.searchParams.set("client_secret", meta.appSecret);
  url.searchParams.set("code", code);
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; error?: { message?: string } };
  if (!res.ok || !json.access_token) throw new MetaApiError(`Meta API ${res.status}: ${json.error?.message ?? "code exchange failed"}`);
  return json.access_token;
}
