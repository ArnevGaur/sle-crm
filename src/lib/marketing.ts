// Shared by the campaign form (client), the preview and the senders (server). Keep it pure.
import { z } from "zod";
import type { CampaignChannel, CustomerCategory, LeadSource } from "@/generated/prisma/enums";
import { CATEGORY_LABELS, SOURCE_LABELS } from "@/lib/labels";

// ── Audience ────────────────────────────────────────────────────────────────

export const AUDIENCE_GROUPS = {
  all: "Everyone",
  open: "Open leads",
  won: "Customers who ordered",
  lost: "Lost leads",
  none: "Contacts with no enquiry",
} as const;
export type AudienceGroup = keyof typeof AUDIENCE_GROUPS;

export const audienceSchema = z.object({
  group: z.enum(Object.keys(AUDIENCE_GROUPS) as [AudienceGroup, ...AudienceGroup[]]).default("all"),
  sources: z.array(z.enum(Object.keys(SOURCE_LABELS) as [LeadSource, ...LeadSource[]])).default([]),
  categories: z.array(z.enum(Object.keys(CATEGORY_LABELS) as [CustomerCategory, ...CustomerCategory[]])).default([]),
  city: z.string().trim().max(80).default(""),
  addedSince: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).default(""),
});
export type AudienceFilter = z.infer<typeof audienceSchema>;
export const EMPTY_AUDIENCE: AudienceFilter = { group: "all", sources: [], categories: [], city: "", addedSince: "" };

export function parseAudience(value: unknown): AudienceFilter {
  const parsed = audienceSchema.safeParse(value);
  return parsed.success ? parsed.data : EMPTY_AUDIENCE;
}

/** "Open leads · Instagram, WhatsApp · Mumbai" */
export function describeAudience(a: AudienceFilter): string {
  const parts: string[] = [AUDIENCE_GROUPS[a.group]];
  if (a.sources.length) parts.push(a.sources.map((s) => SOURCE_LABELS[s]).join(", "));
  if (a.categories.length) parts.push(a.categories.map((c) => CATEGORY_LABELS[c]).join(", "));
  if (a.city) parts.push(a.city);
  if (a.addedSince) parts.push(`added since ${a.addedSince.split("-").reverse().join("/")}`);
  return parts.join(" · ");
}

export const CHANNEL_LABELS: Record<CampaignChannel, string> = { EMAIL: "Email", WHATSAPP: "WhatsApp" };

// ── Personalisation ─────────────────────────────────────────────────────────

export function firstName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first || "there";
}

/** Replaces {{name}} with the first name. Unknown placeholders are left as typed. */
export function personalise(text: string, customer: { name: string }): string {
  return text.replace(/\{\{\s*name\s*\}\}/gi, firstName(customer.name));
}

// ── WhatsApp ────────────────────────────────────────────────────────────────

const isUae = (country: string | null | undefined) => /u\.?a\.?e|emirates|dubai/i.test(country ?? "");

/**
 * International number for wa.me and the Cloud API: digits only, with country code.
 * Ten-digit local numbers get +91 (or +971 for UAE customers).
 */
export function waNumber(phone: string, country?: string | null): string | null {
  const raw = phone.trim();
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (!digits) return null;
  if (raw.startsWith("+") || raw.startsWith("00")) return digits.length >= 8 ? digits : null;
  if (isUae(country)) {
    if (digits.startsWith("971")) return digits;
    return "971" + digits.replace(/^0+/, "");
  }
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  if (digits.length === 11 && digits.startsWith("0")) return "91" + digits.slice(1);
  if (digits.length === 10) return "91" + digits;
  return digits.length >= 11 ? digits : null;
}

export function waLink(number: string, text: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

// ── Email ───────────────────────────────────────────────────────────────────

export type EmailParts = {
  subject: string;
  body: string;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  logoUrl: string;
  company: { name: string; address: string | null; website: string | null };
  unsubscribeUrl: string;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Plain-text paragraphs → HTML, turning bare links into anchors. */
function paragraphs(text: string): string {
  return text
    .trim()
    .split(/\n{2,}/)
    .map((p) => {
      const html = esc(p).replace(/\n/g, "<br>").replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#2f4f48">$1</a>');
      return `<p style="margin:0 0 16px">${html}</p>`;
    })
    .join("");
}

/** Branded, table-based HTML that renders in Gmail, Outlook and Apple Mail. */
export function renderEmailHtml(p: EmailParts): string {
  const cta =
    p.ctaLabel && p.ctaUrl
      ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="border-radius:8px;background:#385c54"><a href="${esc(p.ctaUrl)}" style="display:inline-block;padding:12px 20px;font-size:15px;color:#fdfbf7;text-decoration:none;border-radius:8px">${esc(p.ctaLabel)}</a></td></tr></table>`
      : "";
  const footer = [esc(p.company.name), p.company.address && esc(p.company.address), p.company.website && esc(p.company.website)]
    .filter(Boolean)
    .join(" · ");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.subject)}</title></head>
<body style="margin:0;padding:0;background:#f7f4ee">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f4ee"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 20px"><img src="${esc(p.logoUrl)}" width="32" height="42" alt="${esc(p.company.name)}" style="display:block;border:0"></td></tr>
<tr><td style="background:#fdfbf7;border:1px solid #e9e4da;border-radius:16px;padding:32px 32px 12px;font-family:Jost,'Helvetica Neue',Arial,sans-serif;font-size:16px;line-height:26px;color:#1f1b16">
<div style="width:40px;height:1px;background:#d4a843;margin:0 0 24px"></div>
${paragraphs(p.body)}${cta}
</td></tr>
<tr><td style="padding:20px 4px 0;font-family:Jost,'Helvetica Neue',Arial,sans-serif;font-size:12px;line-height:18px;color:#7b7266">
${footer}<br>You're receiving this because you've been in touch with ${esc(p.company.name)}. <a href="${esc(p.unsubscribeUrl)}" style="color:#7b7266">Unsubscribe</a>
</td></tr>
</table></td></tr></table></body></html>`;
}

export function renderEmailText(p: EmailParts): string {
  const cta = p.ctaLabel && p.ctaUrl ? `\n\n${p.ctaLabel}: ${p.ctaUrl}` : "";
  return `${p.body.trim()}${cta}\n\n—\n${p.company.name}\nUnsubscribe: ${p.unsubscribeUrl}`;
}

// ── Starters ────────────────────────────────────────────────────────────────

export type Starter = { key: string; label: string; channel: CampaignChannel; name: string; subject?: string; body: string; ctaLabel?: string; ctaUrl?: string };

export const STARTERS: Starter[] = [
  {
    key: "email-invite",
    label: "Sales invite",
    channel: "EMAIL",
    name: "New collection invite",
    subject: "A first look at our new handmade collection",
    body: "Hi {{name}},\n\nWe've just finished a new range at Soul Love & Earth: willow baskets, soy candles, cotton totes and gift hampers, all handmade from natural materials.\n\nIf you're planning gifts for your team, your clients or an event, we'd love to put together a selection for you. Reply to this email with what you have in mind and we'll send you a quote.\n\nWarmly,\nThe Soul Love & Earth team",
    ctaLabel: "See the collection",
    ctaUrl: "https://soullovenearth.in",
  },
  {
    key: "email-update",
    label: "Update",
    channel: "EMAIL",
    name: "Studio update",
    subject: "What's new at Soul Love & Earth",
    body: "Hi {{name}},\n\nA quick update from our studio.\n\n[Write your update here: new products, festive gifting, an offer or an event]\n\nReply to this email if you'd like a quote or samples.\n\nWarmly,\nThe Soul Love & Earth team",
  },
  {
    key: "wa-invite",
    label: "Sales invite",
    channel: "WHATSAPP",
    name: "New collection invite",
    body: "Hi {{name}}, this is Soul Love & Earth. We've just launched a new range of handmade baskets, candles and gift hampers. Planning gifts for your team or an event? Reply here and we'll put together a selection and quote for you.\n\nsoullovenearth.in\n\nReply STOP to stop these messages.",
  },
  {
    key: "wa-update",
    label: "Update",
    channel: "WHATSAPP",
    name: "Studio update",
    body: "Hi {{name}}, a quick update from Soul Love & Earth: [write your update here]. Reply here if you'd like a quote.\n\nReply STOP to stop these messages.",
  },
];
