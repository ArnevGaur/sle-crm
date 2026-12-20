// Spreadsheet lead import: column definitions, header auto-matching and value parsing.
// Pure and client-safe, so the browser preview and the server import agree exactly.
import type { CustomerCategory, EnquiryStage, LeadSource, Priority } from "@/generated/prisma/enums";

export const IMPORT_FIELDS = [
  { key: "name", label: "Customer name", synonyms: ["name", "full name", "customer", "customer name", "client", "client name", "contact name", "lead name", "person"] },
  { key: "firstName", label: "First name", synonyms: ["first name", "firstname", "fname", "given name"] },
  { key: "lastName", label: "Last name", synonyms: ["last name", "lastname", "surname", "lname", "family name"] },
  { key: "phone", label: "Phone", synonyms: ["phone", "phone number", "mobile", "mobile number", "mobile no", "phone no", "contact", "contact number", "contact no", "whatsapp", "whatsapp number", "cell", "tel", "telephone", "number"] },
  { key: "altPhone", label: "Alternate phone", synonyms: ["alternate phone", "alt phone", "alternate number", "other phone", "phone 2", "landline", "secondary phone"] },
  { key: "email", label: "Email", synonyms: ["email", "email address", "e-mail", "mail", "email id"] },
  { key: "businessName", label: "Business name", synonyms: ["business", "business name", "company", "company name", "firm", "organisation", "organization", "shop", "store"] },
  { key: "gstin", label: "GSTIN / TRN", synonyms: ["gstin", "gst", "gst number", "gst no", "gstin number", "trn", "trn number", "tax registration number", "vat number", "vat no"] },
  { key: "addressLine", label: "Address", synonyms: ["address", "street", "address line", "full address", "location"] },
  { key: "city", label: "City", synonyms: ["city", "town", "district"] },
  { key: "state", label: "State", synonyms: ["state", "region", "province"] },
  { key: "pincode", label: "PIN code", synonyms: ["pin", "pincode", "pin code", "postal code", "zip", "zip code", "postcode"] },
  { key: "country", label: "Country", synonyms: ["country"] },
  { key: "category", label: "Customer category", synonyms: ["category", "customer category", "customer type", "type", "segment"] },
  { key: "source", label: "Lead source", synonyms: ["source", "lead source", "enquiry source", "inquiry source", "channel", "medium", "platform", "how did you hear"] },
  { key: "productInterest", label: "Product interest", synonyms: ["product", "products", "product interest", "interested in", "interest", "requirement", "item", "items", "looking for", "service"] },
  { key: "productCategory", label: "Product category", synonyms: ["product category", "product type"] },
  { key: "description", label: "Details / message", synonyms: ["details", "description", "message", "comments", "comment", "remarks", "enquiry", "inquiry", "query", "note", "lead notes"] },
  { key: "notes", label: "Customer notes", synonyms: ["customer notes", "notes", "internal notes"] },
  { key: "stage", label: "Stage", synonyms: ["stage", "status", "lead status", "pipeline stage"] },
  { key: "lostReason", label: "Lost reason", synonyms: ["lost reason", "reason lost", "reason"] },
  { key: "priority", label: "Priority", synonyms: ["priority", "urgency", "importance", "hot cold"] },
  { key: "assignedTo", label: "Assigned to", synonyms: ["assigned to", "assignee", "owner", "sales person", "salesperson", "sales rep", "executive", "handled by"] },
  { key: "receivedAt", label: "Received on", synonyms: ["date", "received", "received on", "enquiry date", "inquiry date", "lead date", "created", "created at", "created on", "timestamp", "submitted", "submitted on"] },
  { key: "nextFollowUpOn", label: "Next follow-up", synonyms: ["follow up", "followup", "next follow up", "follow up date", "next followup", "callback", "call back date"] },
  { key: "whatsappOptIn", label: "WhatsApp opt-in", synonyms: ["whatsapp opt in", "whatsapp consent", "whatsapp optin"] },
  { key: "emailOptIn", label: "Email opt-in", synonyms: ["email opt in", "email consent", "email optin", "newsletter"] },
] as const;

export type ImportFieldKey = (typeof IMPORT_FIELDS)[number]["key"];
export type ImportRow = Partial<Record<ImportFieldKey, string>>;
export type ColumnMapping = (ImportFieldKey | "")[];

const canon = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Best-guess CRM field for each column header. Each field is used at most once. */
export function autoMap(headers: string[]): ColumnMapping {
  const used = new Set<ImportFieldKey>();
  const mapping: ColumnMapping = headers.map(() => "");
  // Pass 1: exact synonym matches. Pass 2: headers that contain a synonym ("Customer Mobile No.").
  for (const exact of [true, false]) {
    headers.forEach((h, i) => {
      if (mapping[i]) return;
      const c = canon(h);
      if (!c) return;
      const field = IMPORT_FIELDS.find(
        (f) => !used.has(f.key) && f.synonyms.some((s) => (exact ? c === s : s.length > 3 && ` ${c} `.includes(` ${s} `))),
      );
      if (field) {
        mapping[i] = field.key;
        used.add(field.key);
      }
    });
  }
  return mapping;
}

/** Row-number columns ("Sr No", "#", "S.No.") carry nothing worth keeping. */
export function isSerialColumn(header: string): boolean {
  return /^(sr|s|sl|serial|row|lead|entry)? ?(no|num|number|#)?$|^#$|^index$/.test(canon(header).replace(/\./g, "")) && canon(header).length <= 14;
}

/** The template's headers, in a sensible order for staff filling it in. */
export const TEMPLATE_HEADERS = [
  "Name", "Phone", "Email", "Alternate phone", "Business name", "GSTIN", "Address", "City", "State", "PIN code", "Country",
  "Customer category", "Source", "Product interest", "Product category", "Details", "Stage", "Lost reason", "Priority",
  "Assigned to", "Received on", "Next follow-up", "Customer notes", "WhatsApp opt-in", "Email opt-in",
];

// ─── Value parsing ──────────────────────────────────────────────────────────

const SOURCE_WORDS: [RegExp, LeadSource][] = [
  [/insta|\big\b/, "INSTAGRAM"],
  [/facebook|\bfb\b|meta/, "FACEBOOK"],
  [/whats ?app|\bwa\b/, "WHATSAPP"],
  [/shopify/, "SHOPIFY"],
  [/web|site|google|online|form|seo/, "WEBSITE"],
  [/e ?mail/, "EMAIL"],
  [/phone|call|tele/, "PHONE"],
  [/refer|reference|word of mouth|friend/, "REFERRAL"],
  [/walk|store|shop visit|visit/, "WALK_IN"],
  [/exhibit|expo|fair|event|trade show/, "EXHIBITION"],
];

export function parseSource(v: string | undefined): LeadSource | null {
  const c = canon(v ?? "");
  if (!c) return null;
  return SOURCE_WORDS.find(([re]) => re.test(c))?.[1] ?? "OTHER";
}

const CATEGORY_WORDS: [RegExp, CustomerCategory][] = [
  [/individual|person|retail customer|consumer|b2c|personal/, "INDIVIDUAL"],
  [/corporate|corp|enterprise/, "CORPORATE"],
  [/resell|reseller|retailer|dealer|distributor/, "RESELLER"],
  [/wholesale|bulk/, "WHOLESALE"],
  [/business|company|b2b|firm|cafe|hotel|restaurant|office/, "BUSINESS"],
];

export function parseCategory(v: string | undefined): CustomerCategory | null {
  const c = canon(v ?? "");
  if (!c) return null;
  return CATEGORY_WORDS.find(([re]) => re.test(c))?.[1] ?? "OTHER";
}

const STAGE_WORDS: [RegExp, EnquiryStage][] = [
  [/^new|fresh|^open$|not contacted/, "NEW"],
  [/contact|called|spoke|reached/, "CONTACTED"],
  [/requirement|req received|details received/, "REQUIREMENT_RECEIVED"],
  [/quot.*(pending|prep|to send)|pending quot/, "QUOTATION_PENDING"],
  [/quot|proposal|estimate sent|price sent/, "QUOTATION_SENT"],
  [/negotiat|discussion/, "NEGOTIATION"],
  [/convert|won|closed won|order|sold|purchased/, "CONVERTED"],
  [/lost|closed lost|dead|not interested|rejected|junk|cancel/, "LOST"],
];

/** Null = unrecognised (the row falls back to New with a warning). */
export function parseStage(v: string | undefined): EnquiryStage | null | undefined {
  const c = canon(v ?? "");
  if (!c) return undefined;
  return STAGE_WORDS.find(([re]) => re.test(c))?.[1] ?? null;
}

export function parsePriority(v: string | undefined): Priority | null {
  const c = canon(v ?? "");
  if (!c) return null;
  if (/urgent|critical|asap|very hot|p0/.test(c)) return "URGENT";
  if (/high|hot|p1/.test(c)) return "HIGH";
  if (/low|cold|p3/.test(c)) return "LOW";
  if (/med|normal|warm|p2/.test(c)) return "MEDIUM";
  return null;
}

export function parseBool(v: string | undefined): boolean {
  return /^(y|yes|true|1|✓|✔|agreed|opted in|subscribed)$/i.test((v ?? "").trim());
}

/**
 * Dates arrive as "YYYY-MM-DD" / "YYYY-MM-DDTHH:mm" (from Excel date cells, converted in the
 * browser) or as typed text. Typed day/month/year is read the Indian way: 05/12/2026 = 5 Dec.
 * Returns "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm", or null if it isn't a date.
 */
export function parseDateText(v: string | undefined): string | null {
  const s = (v ?? "").trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/);
  let y: number, mo: number, d: number, hh: number | null = null, mm = 0;
  if (m) {
    [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (m[4]) [hh, mm] = [Number(m[4]), Number(m[5])];
  } else if ((m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})(?:,?\s+(\d{1,2}):(\d{2})\s*(am|pm)?)?$/i))) {
    [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (y < 100) y += 2000;
    if (m[4]) {
      const ampm = m[6]?.toLowerCase();
      hh = ampm ? (Number(m[4]) % 12) + (ampm === "pm" ? 12 : 0) : Number(m[4]);
      mm = Number(m[5]);
    }
  } else {
    const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    m = s.toLowerCase().match(/^(\d{1,2})(?:st|nd|rd|th)?[\s\-]+([a-z]{3})[a-z]*[\s\-,]+(\d{4})$/);
    if (!m) return null;
    [d, mo, y] = [Number(m[1]), months.indexOf(m[2]) + 1, Number(m[3])];
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCDate() !== d) return null; // e.g. 31/02
  const date = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return hh === null ? date : `${date}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export const digits = (v: string | undefined) => (v ?? "").replace(/\D/g, "");
export const looksLikeEmail = (v: string | undefined) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((v ?? "").trim());

/** Quick client-side check used for the preview; the server re-validates everything. */
export function rowProblem(row: ImportRow): string | null {
  const hasPhone = digits(row.phone).length >= 7;
  const hasEmail = looksLikeEmail(row.email);
  if (!hasPhone && !hasEmail) return row.phone || row.email ? "Phone or email looks invalid" : "No phone or email";
  return null;
}
