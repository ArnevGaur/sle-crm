/**
 * Seeds an admin account, demo team members, a few products and realistic sample
 * customers/enquiries so the pipeline has something to show.
 *
 *   npm run db:seed            # only runs if the database has no users yet
 *   npx prisma db seed -- --demo # also adds sample customers + enquiries
 *
 * All demo data is fictional.
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import type { EnquiryStage, LeadSource, Priority, CustomerCategory, InteractionType } from "../src/generated/prisma/enums";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
const withDemo = process.argv.includes("--demo");

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? "admin@sle.local";
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? "ChangeMe-Admin-2026";
const DEMO_PASSWORD = "Demo-Password-2026";

const STAGE_ORDER: EnquiryStage[] = ["NEW", "CONTACTED", "REQUIREMENT_RECEIVED", "QUOTATION_PENDING", "QUOTATION_SENT", "NEGOTIATION"];

// Deterministic pseudo-random so re-seeding gives the same demo set.
let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
const daysAgo = (n: number, hour = 11) => {
  const d = new Date(Date.now() - n * 86400000);
  d.setUTCHours(hour - 5, 30, 0, 0); // ~business hours IST
  return d;
};
const dbDate = (offsetDays: number) => {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};
const counters: Record<string, number> = {};
const code = (kind: string, prefix: string) => `${prefix}${String((counters[kind] = (counters[kind] ?? 0) + 1)).padStart(5, "0")}`;

async function main() {
  const existing = await db.user.count();
  if (existing > 0) {
    console.log(`Database already has ${existing} user(s); skipping seed.`);
    return;
  }

  const admin = await db.user.create({
    data: { name: "SLE Admin", email: ADMIN_EMAIL, role: "ADMIN", passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 10) },
  });
  console.log(`Created admin: ${ADMIN_EMAIL} / ${ADMIN_PASSWORD}  ← change this after first sign-in`);

  await db.product.createMany({
    data: [
      { sku: "RUG-JUTE-35", name: "Handwoven jute rug 3x5 ft", category: "Home décor", unitPrice: 2400, taxRatePct: 12 },
      { sku: "BAG-COT-TOTE", name: "Organic cotton tote bag", category: "Bags", unitPrice: 350, taxRatePct: 5 },
      { sku: "HAMP-WILLOW", name: "Willow gift hamper basket", category: "Gifting", unitPrice: 1200, taxRatePct: 12 },
      { sku: "CAND-SOY-200", name: "Soy wax candle 200g", category: "Home décor", unitPrice: 650, taxRatePct: 18 },
      { sku: "PLNT-CERAMIC", name: "Ceramic planter, medium", category: "Garden", unitPrice: 900, taxRatePct: 12 },
    ],
  });

  if (!withDemo) return;

  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const [priya, rahul, meera] = await Promise.all([
    db.user.create({ data: { name: "Priya Sharma", email: "priya@sle.local", role: "SALES", passwordHash: hash } }),
    db.user.create({ data: { name: "Rahul Verma", email: "rahul@sle.local", role: "SALES", passwordHash: hash } }),
    db.user.create({ data: { name: "Meera Iyer", email: "meera@sle.local", role: "MANAGEMENT", passwordHash: hash } }),
  ]);
  await db.user.create({ data: { name: "Arjun Nair", email: "accounts@sle.local", role: "ACCOUNTS", passwordHash: hash } });
  console.log(`Created demo users (password ${DEMO_PASSWORD}): priya@, rahul@, meera@, accounts@sle.local`);
  const sales = [priya, rahul, meera];

  const people: [string, string | null, CustomerCategory, string][] = [
    ["Ananya Kapoor", null, "INDIVIDUAL", "Mumbai"],
    ["Vikram Rao", "Rao Interiors", "BUSINESS", "Bengaluru"],
    ["Sneha Patel", null, "INDIVIDUAL", "Ahmedabad"],
    ["Karan Malhotra", "Malhotra Events", "BUSINESS", "Delhi"],
    ["Divya Menon", "Greenleaf Cafés Pvt Ltd", "CORPORATE", "Kochi"],
    ["Rohit Gupta", null, "INDIVIDUAL", "Jaipur"],
    ["Fatima Sheikh", "Nest & Bloom", "RESELLER", "Hyderabad"],
    ["Aditya Joshi", "Joshi Exports", "WHOLESALE", "Pune"],
    ["Kavya Reddy", null, "INDIVIDUAL", "Chennai"],
    ["Sameer Khan", "UrbanRoots Studio", "BUSINESS", "Mumbai"],
    ["Neha Agarwal", "TechNova Solutions", "CORPORATE", "Gurugram"],
    ["Ishaan Bose", null, "INDIVIDUAL", "Kolkata"],
    ["Pooja Desai", "The Craft Box", "RESELLER", "Surat"],
    ["Manish Tiwari", null, "INDIVIDUAL", "Lucknow"],
    ["Lakshmi Pillai", "Coastal Homes", "BUSINESS", "Thiruvananthapuram"],
  ];
  const products = [
    ["Jute rugs for living room", "Home décor"],
    ["Corporate Diwali gift hampers x 150", "Gifting"],
    ["Custom printed cotton totes x 500", "Bags"],
    ["Soy candles for wedding favours x 200", "Home décor"],
    ["Ceramic planters for café", "Garden"],
    ["Willow baskets, bulk order", "Gifting"],
    ["Mixed décor for store launch", "Home décor"],
  ] as const;
  const sources: LeadSource[] = ["WHATSAPP", "WHATSAPP", "INSTAGRAM", "WEBSITE", "REFERRAL", "PHONE", "EXHIBITION", "EMAIL"];
  const priorities: Priority[] = ["LOW", "MEDIUM", "MEDIUM", "HIGH", "URGENT"];
  const noteTypes: InteractionType[] = ["CALL", "WHATSAPP", "EMAIL", "MEETING"];

  let i = 0;
  for (const [name, business, category, city] of people) {
    i++;
    const phone = `+91 98${String(10000000 + i * 7919).slice(0, 8)}`;
    const source = pick(sources);
    const firstDaysAgo = Math.floor(rand() * 80) + 5;
    const customer = await db.customer.create({
      data: {
        code: code("customer", "SLE-C-"),
        name,
        businessName: business,
        phone,
        phoneNormalized: phone.replace(/\D/g, "").slice(-10),
        email: `${name.split(" ")[0].toLowerCase()}@example.com`,
        category,
        source,
        city,
        state: null,
        country: "India",
        whatsappOptIn: rand() > 0.4,
        emailOptIn: rand() > 0.6,
        createdById: admin.id,
        createdAt: daysAgo(firstDaysAgo),
      },
    });
    await db.interaction.create({ data: { customerId: customer.id, type: "SYSTEM", summary: "Customer record created", userId: admin.id, occurredAt: daysAgo(firstDaysAgo) } });

    const nEnq = rand() > 0.7 ? 2 : 1;
    let firstEnquiryAt: Date | null = null;
    let lastAt = daysAgo(firstDaysAgo);
    for (let k = 0; k < nEnq; k++) {
      const received = daysAgo(firstDaysAgo - k * 3);
      firstEnquiryAt ??= received;
      const owner = pick(sales);
      const r = rand();
      const finalStage: EnquiryStage = r < 0.15 ? "CONVERTED" : r < 0.25 ? "LOST" : STAGE_ORDER[Math.floor(rand() * STAGE_ORDER.length)];
      const [product, productCategory] = pick(products);
      const enquiry = await db.enquiry.create({
        data: {
          code: code("enquiry", "ENQ-"),
          customerId: customer.id,
          source,
          receivedAt: received,
          productInterest: product,
          productCategory,
          description: "Sample enquiry generated for demo purposes.",
          stage: finalStage,
          priority: pick(priorities),
          assignedToId: rand() > 0.1 ? owner.id : null,
          nextFollowUpOn: finalStage === "CONVERTED" || finalStage === "LOST" ? null : dbDate(Math.floor(rand() * 10) - 4),
          lostReason: finalStage === "LOST" ? pick(["Budget too low", "Chose another supplier", "No response after quote"]) : null,
          closedAt: finalStage === "CONVERTED" || finalStage === "LOST" ? daysAgo(Math.max(1, firstDaysAgo - 10)) : null,
          createdById: owner.id,
          createdAt: received,
        },
      });
      await db.interaction.create({
        data: { customerId: customer.id, enquiryId: enquiry.id, type: "SYSTEM", summary: `Enquiry ${enquiry.code} received: ${product}`, occurredAt: received, userId: owner.id },
      });

      // Walk the stage history up to the final stage.
      const path: EnquiryStage[] =
        finalStage === "CONVERTED" ? [...STAGE_ORDER, "CONVERTED"]
        : finalStage === "LOST" ? [...STAGE_ORDER.slice(0, 1 + Math.floor(rand() * 5)), "LOST"]
        : STAGE_ORDER.slice(0, STAGE_ORDER.indexOf(finalStage) + 1);
      let prev: EnquiryStage | null = null;
      const span = Math.max(1, firstDaysAgo - k * 3 - 1);
      for (let s = 0; s < path.length; s++) {
        const at = new Date(received.getTime() + (s / Math.max(1, path.length)) * span * 86400000);
        await db.enquiryStageChange.create({
          data: { enquiryId: enquiry.id, fromStage: prev, toStage: path[s], changedById: owner.id, changedAt: at, note: path[s] === "LOST" ? enquiry.lostReason : null },
        });
        if (s > 0) {
          const t = pick(noteTypes);
          await db.interaction.create({
            data: {
              customerId: customer.id,
              enquiryId: enquiry.id,
              type: t,
              summary: t === "CALL" ? "Spoke on the phone, discussed quantities and timeline." : t === "WHATSAPP" ? "Shared product photos and price range on WhatsApp." : t === "EMAIL" ? "Sent catalogue and follow-up email." : "Met at the studio to review samples.",
              occurredAt: at,
              userId: owner.id,
            },
          });
        }
        if (at > lastAt) lastAt = at;
        prev = path[s];
      }
    }
    await db.customer.update({ where: { id: customer.id }, data: { firstEnquiryAt, lastInteractionAt: lastAt } });
  }

  for (const [key, value] of Object.entries(counters)) {
    await db.counter.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
  console.log(`Created ${people.length} demo customers and ${counters.enquiry} enquiries.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
