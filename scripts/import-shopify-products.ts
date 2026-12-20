// Imports a Shopify "products_export.csv" into the CRM product catalog.
//
//   npx tsx scripts/import-shopify-products.ts <file.csv>            preview only, writes nothing
//   npx tsx scripts/import-shopify-products.ts <file.csv> --apply    write to DATABASE_URL
//
// Each Shopify variant becomes one CRM product. Re-running is safe: rows are matched on
// shopifyProductId (handle, plus the variant value when there are several), so prices and
// names are updated in place and nothing is duplicated. Products removed from Shopify are
// left alone.
//
// Shopify prices in India are shown GST-inclusive, while the CRM stores prices before GST,
// so the price is divided by (1 + GST%). Pass --prices-exclude-gst if the store's prices
// are already net of GST.

import "dotenv/config";
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { isShopifyImage } from "../src/lib/quote-image";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const apply = args.includes("--apply");
const pricesIncludeGst = !args.includes("--prices-exclude-gst");
if (!file) {
  console.error(
    "Usage: npx tsx scripts/import-shopify-products.ts <products_export.csv> [--apply] [--prices-exclude-gst]",
  );
  process.exit(1);
}

type Row = Record<string, string>;
const wb = XLSX.read(readFileSync(file, "utf8"), { type: "string", raw: true });
const rows = XLSX.utils.sheet_to_json<Row>(wb.Sheets[wb.SheetNames[0]], {
  defval: "",
  raw: false,
});

// Spreadsheet apps prefix numeric-looking cells with ' to keep them as text.
const clean = (v: string | undefined) => (v ?? "").replace(/^'/, "").trim();
const col = (r: Row, prefix: string) =>
  clean(r[Object.keys(r).find((k) => k.startsWith(prefix)) ?? ""]);

const stripBrand = (title: string) =>
  title.replace(/\s*\|\s*Soul Love\s*&?\s*E?a?r?t?h?\s*\)?$/i, "").trim();
const toText = (html: string) =>
  html
    .replace(/<\/(p|li|h\d)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&#39;|&rsquo;/g, "’")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const round2 = (n: number) => Math.round(n * 100) / 100;

type Parent = {
  title: string;
  image: string | null;
  body: string;
  type: string;
  category: string;
  gst: number;
  status: string;
  published: boolean;
  option: string;
};
type Item = {
  shopifyProductId: string;
  imageUrl: string | null;
  sku: string | null;
  name: string;
  category: string | null;
  description: string | null;
  unitPrice: number;
  taxRatePct: number;
  active: boolean;
};

const parents = new Map<string, Parent>();
const items: Item[] = [];
const skipped: string[] = [];

for (const r of rows) {
  const handle = clean(r["Handle"]);
  if (!handle) continue;
  if (clean(r["Title"])) {
    parents.set(handle, {
      title: stripBrand(clean(r["Title"])),
      image: isShopifyImage(clean(r["Image Src"]))
        ? clean(r["Image Src"])
        : null,
      body: r["Body (HTML)"] ?? "",
      type: clean(r["Type"]),
      category: clean(r["Product Category"]),
      gst: Number(col(r, "GST Rate")) || 0,
      status: clean(r["Status"]).toLowerCase(),
      published: clean(r["Published"]).toLowerCase() === "true",
      option: clean(r["Option1 Name"]),
    });
  }
  const priceText = clean(r["Variant Price"]);
  if (!priceText) continue; // image-only row
  const p = parents.get(handle);
  if (!p) {
    skipped.push(`${handle}: variant row before its product row`);
    continue;
  }
  const value = clean(r["Option1 Value"]);
  const isVariant = value && value !== "Default Title";
  const gross = Number(priceText) || 0;
  const net = pricesIncludeGst && p.gst ? gross / (1 + p.gst / 100) : gross;
  const category =
    p.type ||
    (p.category && p.category !== "Uncategorized"
      ? p.category.split(">").pop()!.trim()
      : "");
  items.push({
    shopifyProductId: isVariant ? `${handle}#${slug(value)}` : handle,
    imageUrl: p.image,
    sku: clean(r["Variant SKU"]) || null,
    name: isVariant ? `${p.title} (${value})` : p.title,
    category: category || null,
    description: toText(p.body).slice(0, 2000) || null,
    unitPrice: round2(net),
    taxRatePct: p.gst,
    // Drafts and unpriced items are kept but hidden from quotation pickers.
    active: p.status === "active" && gross > 0,
  });
}

const active = items.filter((i) => i.active);
const byCat = new Map<string, number>();
for (const i of items)
  byCat.set(
    i.category ?? "(none)",
    (byCat.get(i.category ?? "(none)") ?? 0) + 1,
  );

console.log(
  `Read ${rows.length} CSV rows -> ${items.length} products (${active.length} active, ${items.length - active.length} inactive: draft or no price)`,
);
console.log(
  `Prices: ${pricesIncludeGst ? "treated as GST-inclusive, stored before GST" : "stored as-is (already before GST)"}`,
);
console.log(
  "By category:",
  Object.fromEntries([...byCat].sort((a, b) => b[1] - a[1])),
);
console.log("Sample:");
for (const i of active.slice(0, 5))
  console.log(
    `  ${i.name} | ${i.category} | ₹${i.unitPrice} + ${i.taxRatePct}% GST`,
  );
if (skipped.length) console.log("Skipped:", skipped);

if (!apply) {
  console.log("\nPreview only. Re-run with --apply to write to the database.");
  process.exit(0);
}

async function write() {
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  });
  let created = 0;
  let updated = 0;
  for (const i of items) {
    const existing = await db.product.findUnique({
      where: { shopifyProductId: i.shopifyProductId },
      select: { id: true },
    });
    const data = {
      ...i,
      unitPrice: i.unitPrice.toFixed(2),
      taxRatePct: i.taxRatePct.toFixed(2),
    };
    if (existing) {
      // Keep the CRM-only AED price; everything Shopify owns is refreshed.
      await db.product.update({ where: { id: existing.id }, data });
      updated++;
    } else {
      await db.product.create({ data });
      created++;
    }
  }
  console.log(`\nDone: ${created} created, ${updated} updated.`);
  await db.$disconnect();
}

write().catch((e) => {
  console.error(e);
  process.exit(1);
});
