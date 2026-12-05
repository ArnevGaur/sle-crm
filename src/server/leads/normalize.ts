import type { LeadSource } from "@/generated/prisma/enums";

/** A lead in the CRM's own terms, whatever form or platform it came from. */
export type NormalizedLead = {
  name: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  productInterest: string | null;
  message: string | null;
  /** Any other answers on the form, shown on the enquiry so nothing is lost. */
  extra: [label: string, value: string][];
  source: LeadSource;
  receivedAt: Date;
  /** Where it came from, e.g. "Facebook lead ad · Spring campaign". Shown in the timeline. */
  via: string;
};

type Role = "name" | "first" | "last" | "phone" | "email" | "city" | "product" | "message" | "skip";

// Keys are compared after normalising: lowercase, "your-" prefix removed (Contact Form 7),
// and every non-alphanumeric character dropped. So "Phone Number", "phone_number" and
// "your-phone" all become "phonenumber" / "phone".
const KEYS: Record<string, Role> = {
  name: "name", fullname: "name", yourname: "name", customername: "name", contactname: "name",
  firstname: "first", fname: "first", lastname: "last", lname: "last", surname: "last",
  phone: "phone", phonenumber: "phone", mobile: "phone", mobilenumber: "phone", tel: "phone",
  telephone: "phone", contactnumber: "phone", whatsapp: "phone", whatsappnumber: "phone", contact: "phone",
  email: "email", emailaddress: "email", mail: "email",
  city: "city", town: "city",
  product: "product", products: "product", productinterest: "product", interestedin: "product",
  interest: "product", subject: "product", service: "product", category: "product",
  message: "message", comments: "message", comment: "message", enquiry: "message", inquiry: "message",
  requirement: "message", requirements: "message", details: "message", notes: "message", query: "message",
  // Form-plugin plumbing that isn't a customer answer.
  id: "skip", entryid: "skip", submissionid: "skip", formid: "skip", formname: "skip", key: "skip",
  secret: "skip", token: "skip", gdpr: "skip", acceptance: "skip", consent: "skip", recaptcha: "skip",
  grecaptcharesponse: "skip", cf7: "skip", wpcf7: "skip", pageurl: "skip", referrer: "skip", source: "skip",
};

export function normaliseKey(key: string): string {
  return key.toLowerCase().replace(/^your[-_ ]?/, "").replace(/[^a-z0-9]/g, "");
}

const clean = (v: unknown, max = 500): string | null => {
  if (v === null || v === undefined) return null;
  const s = (Array.isArray(v) ? v.join(", ") : String(v)).trim();
  return s ? s.slice(0, max) : null;
};

const prettyLabel = (key: string) =>
  key.replace(/^your[-_ ]?/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/^./, (c) => c.toUpperCase());

/**
 * Maps a flat set of form answers onto lead fields. Unrecognised keys go to `extra`.
 * Keys starting with "_" (WordPress/plugin internals) are dropped.
 */
export function mapFields(fields: [string, unknown][]): Omit<NormalizedLead, "source" | "receivedAt" | "via"> {
  const out = { name: null, phone: null, email: null, city: null, productInterest: null, message: null, extra: [] } as Omit<
    NormalizedLead,
    "source" | "receivedAt" | "via"
  >;
  let first: string | null = null;
  let last: string | null = null;

  for (const [rawKey, rawValue] of fields) {
    if (rawKey.startsWith("_")) continue;
    const value = clean(rawValue, 2000);
    if (!value) continue;
    const key = normaliseKey(rawKey);
    let role: Role | undefined = KEYS[key];
    // Fuzzy fallbacks for custom question names like "your_phone_no" or "what_product_are_you_looking_for".
    if (!role) {
      if (/phone|mobile|whatsapp/.test(key)) role = "phone";
      else if (/email/.test(key)) role = "email";
      else if (/product|interest/.test(key)) role = "product";
      else if (/message|requirement|enquiry|inquiry|comment/.test(key)) role = "message";
    }
    switch (role) {
      case "skip":
        break;
      case "name": out.name ??= value.slice(0, 200); break;
      case "first": first ??= value; break;
      case "last": last ??= value; break;
      case "phone": if (!out.phone) out.phone = value.slice(0, 30); else out.extra.push([prettyLabel(rawKey), value]); break;
      case "email": out.email ??= value.toLowerCase().slice(0, 200); break;
      case "city": out.city ??= value.slice(0, 100); break;
      case "product": if (!out.productInterest) out.productInterest = value.slice(0, 300); else out.extra.push([prettyLabel(rawKey), value]); break;
      case "message": out.message = out.message ? `${out.message}\n${value}` : value; break;
      default: out.extra.push([prettyLabel(rawKey), value]);
    }
  }
  if (!out.name && (first || last)) out.name = [first, last].filter(Boolean).join(" ").slice(0, 200);
  if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) {
    out.extra.push(["Email (as entered)", out.email]);
    out.email = null;
  }
  return out;
}

/** Turns a JSON body or form submission into ordered [key, value] pairs, flattening one level of nesting. */
export function flattenBody(body: unknown): [string, unknown][] {
  if (!body || typeof body !== "object") return [];
  const pairs: [string, unknown][] = [];
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      // e.g. WPForms {"fields": {"1": {"name": "Phone", "value": "..."}}} or {"data": {...}}
      for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) {
        if (v2 && typeof v2 === "object" && !Array.isArray(v2) && "value" in v2) {
          const label = (v2 as { name?: unknown; label?: unknown }).name ?? (v2 as { label?: unknown }).label ?? k2;
          pairs.push([String(label), (v2 as { value: unknown }).value]);
        } else if (typeof v2 !== "object" || Array.isArray(v2)) {
          pairs.push([k2, v2]);
        }
      }
    } else {
      pairs.push([k, v]);
    }
  }
  return pairs;
}

/** A Meta lead's field_data list: [{ name: "full_name", values: ["Asha"] }, ...]. */
export type MetaFieldData = { name: string; values?: string[] }[];

export type MetaLead = {
  id: string;
  created_time?: string;
  field_data?: MetaFieldData;
  form_id?: string;
  ad_name?: string;
  campaign_name?: string;
  platform?: string; // "fb" | "ig"
  is_organic?: boolean;
};

export function normaliseMetaLead(lead: MetaLead, formName?: string | null): NormalizedLead {
  const mapped = mapFields((lead.field_data ?? []).map((f) => [f.name, f.values ?? []]));
  const instagram = lead.platform?.toLowerCase() === "ig";
  const via = [
    instagram ? "Instagram lead ad" : "Facebook lead ad",
    formName ? `form “${formName}”` : null,
    lead.campaign_name ? `campaign “${lead.campaign_name}”` : null,
    lead.ad_name ? `ad “${lead.ad_name}”` : null,
    lead.is_organic ? "organic" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const created = lead.created_time ? new Date(lead.created_time) : null;
  return {
    ...mapped,
    productInterest: mapped.productInterest ?? clean(lead.campaign_name, 300) ?? clean(formName, 300) ?? null,
    source: instagram ? "INSTAGRAM" : "FACEBOOK",
    receivedAt: created && !Number.isNaN(created.getTime()) ? created : new Date(),
    via,
  };
}
