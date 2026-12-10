"use server";

import type { LeadSource } from "@/generated/prisma/enums";
import { AuthError, requireActionUser, type CurrentUser } from "@/lib/auth";
import { db, type Tx } from "@/lib/db";
import { nextCode } from "@/lib/codes";
import { can } from "@/lib/permissions";
import { dateKeyToDbDate, fromDateTimeLocalValue } from "@/lib/time";
import { SOURCE_LABELS } from "@/lib/labels";
import {
  digits,
  looksLikeEmail,
  parseBool,
  parseCategory,
  parseDateText,
  parsePriority,
  parseSource,
  parseStage,
  type ImportRow,
} from "@/lib/lead-import";

export type ImportOptions = { defaultSource: LeadSource; ifCustomerExists: "add" | "skip" };
export type RowResult = {
  row: number; // spreadsheet row number, for the error report
  status: "created" | "added" | "skipped" | "error";
  message?: string;
  warnings?: string[];
  customer?: { id: string; code: string; name: string };
  enquiryCode?: string;
};

const MAX_ROWS_PER_CALL = 200;
const pick = (c: { id: string; code: string; name: string }) => ({ id: c.id, code: c.code, name: c.name });
const MAX_ROWS_PER_FILE = 5000;

async function importer(): Promise<CurrentUser> {
  return requireActionUser("enquiry:edit");
}

export async function startImportAction(fileName: string, rowCount: number): Promise<{ batchId?: string; error?: string }> {
  let user: CurrentUser;
  try {
    user = await importer();
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
  if (!Number.isInteger(rowCount) || rowCount < 1) return { error: "The file has no rows to import." };
  if (rowCount > MAX_ROWS_PER_FILE) return { error: `Please split the file: at most ${MAX_ROWS_PER_FILE} rows per import.` };
  const batch = await db.importBatch.create({
    data: { fileName: fileName.slice(0, 200) || "spreadsheet", rowCount, createdById: user.id },
    select: { id: true },
  });
  return { batchId: batch.id };
}

const t = (v: string | undefined, max: number) => {
  const s = (v ?? "").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};
const multiline = (v: string | undefined, max: number) => {
  const s = (v ?? "").trim();
  return s ? s.slice(0, max) : null;
};

export async function importRowsAction(
  batchId: string,
  rows: { row: number; data: ImportRow }[],
  options: ImportOptions,
): Promise<{ results?: RowResult[]; error?: string }> {
  let user: CurrentUser;
  try {
    user = await importer();
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
  if (!Array.isArray(rows) || rows.length > MAX_ROWS_PER_CALL) return { error: "Too many rows in one request." };
  if (!(options.defaultSource in SOURCE_LABELS)) return { error: "Unknown default source." };
  const batch = await db.importBatch.findUnique({ where: { id: batchId }, select: { createdById: true, undoneAt: true } });
  if (!batch || batch.createdById !== user.id || batch.undoneAt) return { error: "This import can't be continued." };

  const team = await db.user.findMany({ where: { active: true }, select: { id: true, name: true, email: true } });
  const fileName = (await db.importBatch.findUnique({ where: { id: batchId }, select: { fileName: true } }))!.fileName;

  const results: RowResult[] = [];
  for (const { row, data } of rows) {
    try {
      results.push(await importOne(row, data ?? {}, { user, batchId, fileName, options, team }));
    } catch (e) {
      console.error(`[import] row ${row} failed:`, e);
      results.push({ row, status: "error", message: "Couldn't be saved (unexpected error). Try this row again." });
    }
  }

  const count = (s: RowResult["status"]) => results.filter((r) => r.status === s).length;
  await db.importBatch.update({
    where: { id: batchId },
    data: {
      createdCustomers: { increment: count("created") },
      createdEnquiries: { increment: count("created") + count("added") },
      skipped: { increment: count("skipped") },
      failed: { increment: count("error") },
    },
  });
  return { results };
}

type Ctx = {
  user: CurrentUser;
  batchId: string;
  fileName: string;
  options: ImportOptions;
  team: { id: string; name: string; email: string }[];
};

async function importOne(row: number, r: ImportRow, ctx: Ctx): Promise<RowResult> {
  const warnings: string[] = [];

  // ── Contact ──
  const phoneDigits = digits(r.phone);
  const hasPhone = phoneDigits.length >= 7;
  const phoneNorm = hasPhone ? phoneDigits.slice(-10) : "";
  const emailRaw = t(r.email, 200)?.toLowerCase() ?? null;
  const email = emailRaw && looksLikeEmail(emailRaw) ? emailRaw : null;
  if (r.phone?.trim() && !hasPhone) warnings.push(`Phone “${r.phone.trim()}” isn't a valid number`);
  if (emailRaw && !email) warnings.push(`Email “${emailRaw}” isn't valid`);
  if (!hasPhone && !email) return { row, status: "error", message: "No valid phone number or email", warnings };

  const name =
    t(r.name, 200) ?? t([r.firstName, r.lastName].filter(Boolean).join(" "), 200) ?? email ?? (t(r.phone, 30) as string);

  // ── Classification ──
  const source = parseSource(r.source) ?? ctx.options.defaultSource;
  const businessName = t(r.businessName, 200);
  const category = parseCategory(r.category) ?? (businessName ? "BUSINESS" : "INDIVIDUAL");
  const stageParsed = parseStage(r.stage);
  if (stageParsed === null) warnings.push(`Stage “${r.stage}” not recognised; set to New`);
  const stage = stageParsed ?? "NEW";
  const priority = parsePriority(r.priority) ?? "MEDIUM";
  if (r.priority?.trim() && !parsePriority(r.priority)) warnings.push(`Priority “${r.priority}” not recognised; set to Medium`);

  let assignedToId: string | null = null;
  const who = r.assignedTo?.trim().toLowerCase();
  if (who) {
    const exact = ctx.team.find((u) => u.email.toLowerCase() === who || u.name.toLowerCase() === who);
    const byFirst = ctx.team.filter((u) => u.name.toLowerCase().split(" ")[0] === who);
    assignedToId = exact?.id ?? (byFirst.length === 1 ? byFirst[0].id : null);
    if (!assignedToId) warnings.push(`“${r.assignedTo}” isn't an active team member; left unassigned`);
  }

  // ── Dates ──
  let receivedAt = new Date();
  if (r.receivedAt?.trim()) {
    const d = parseDateText(r.receivedAt);
    const parsed = d ? fromDateTimeLocalValue(d.includes("T") ? d : `${d}T00:00`) : null;
    if (parsed) receivedAt = parsed;
    else warnings.push(`Date “${r.receivedAt}” not recognised; used today`);
  }
  let nextFollowUpOn: Date | null = null;
  if (r.nextFollowUpOn?.trim()) {
    const d = parseDateText(r.nextFollowUpOn);
    nextFollowUpOn = d ? dateKeyToDbDate(d.slice(0, 10)) : null;
    if (!nextFollowUpOn) warnings.push(`Follow-up date “${r.nextFollowUpOn}” not recognised`);
  }

  // ── Enquiry text ──
  const description = multiline(r.description, 5000);
  const productInterest =
    t(r.productInterest, 300) ?? (description ? description.split("\n")[0].slice(0, 120) : null) ?? "Imported lead";
  const closed = stage === "CONVERTED" || stage === "LOST";
  const lostReason = stage === "LOST" ? (t(r.lostReason, 500) ?? "Not specified (imported)") : null;

  const customerData = {
    altPhone: t(r.altPhone, 30),
    businessName,
    gstin: t(r.gstin, 20)?.toUpperCase() ?? null,
    addressLine: t(r.addressLine, 300),
    city: t(r.city, 100),
    state: t(r.state, 100),
    pincode: t(r.pincode, 12),
    country: t(r.country, 100),
  };

  return db.$transaction(async (tx: Tx): Promise<RowResult> => {
    // Serialise per person so two rows for the same person can't create two customers.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${hasPhone ? phoneNorm : email}))`;
    const existing = await tx.customer.findFirst({
      where: { OR: [...(hasPhone ? [{ phoneNormalized: phoneNorm }] : []), ...(email ? [{ email: { equals: email, mode: "insensitive" as const } }] : [])] },
      orderBy: { createdAt: "asc" },
    });

    let customer: { id: string; code: string; name: string };
    let isNew = false;
    if (existing) {
      if (ctx.options.ifCustomerExists === "skip") {
        return { row, status: "skipped", message: `Customer already exists (${existing.code})`, customer: pick(existing), warnings };
      }
      // Re-uploading the same sheet shouldn't double up enquiries.
      const same = await tx.enquiry.findFirst({
        where: { customerId: existing.id, productInterest, description },
        select: { code: true },
      });
      if (same) return { row, status: "skipped", message: `Already in the CRM as ${same.code}`, customer: pick(existing), warnings };

      // Fill gaps only; never overwrite what staff have entered.
      const patch: Record<string, string> = {};
      if (!existing.email && email) patch.email = email;
      if (!existing.phoneNormalized && hasPhone) Object.assign(patch, { phone: r.phone!.trim().slice(0, 30), phoneNormalized: phoneNorm });
      for (const [k, v] of Object.entries(customerData)) {
        if (v && !existing[k as keyof typeof existing]) patch[k] = v;
      }
      if (Object.keys(patch).length) await tx.customer.update({ where: { id: existing.id }, data: patch });
      customer = pick(existing);
    } else {
      isNew = true;
      customer = await tx.customer.create({
        data: {
          code: await nextCode(tx, "customer"),
          name,
          phone: hasPhone ? r.phone!.trim().slice(0, 30) : "",
          phoneNormalized: phoneNorm,
          email,
          ...customerData,
          country: customerData.country ?? "India",
          category,
          source,
          notes: multiline(r.notes, 2000),
          whatsappOptIn: parseBool(r.whatsappOptIn),
          emailOptIn: parseBool(r.emailOptIn),
          createdById: ctx.user.id,
          importBatchId: ctx.batchId,
        },
        select: { id: true, code: true, name: true },
      });
      await tx.interaction.create({
        data: {
          customerId: customer.id,
          type: "SYSTEM",
          summary: `Customer record created (imported from ${ctx.fileName})`,
          occurredAt: receivedAt,
          userId: ctx.user.id,
        },
      });
    }

    const enquiry = await tx.enquiry.create({
      data: {
        code: await nextCode(tx, "enquiry"),
        customerId: customer.id,
        source,
        receivedAt,
        productInterest,
        productCategory: t(r.productCategory, 100),
        description,
        stage,
        priority,
        nextFollowUpOn: closed ? null : nextFollowUpOn,
        lostReason,
        closedAt: closed ? receivedAt : null,
        assignedToId,
        createdById: ctx.user.id,
        importBatchId: ctx.batchId,
      },
      select: { id: true, code: true },
    });
    await tx.enquiryStageChange.create({
      data: { enquiryId: enquiry.id, toStage: stage, note: `Imported from ${ctx.fileName}`, changedById: ctx.user.id, changedAt: receivedAt },
    });
    await tx.interaction.create({
      data: {
        customerId: customer.id,
        enquiryId: enquiry.id,
        type: "SYSTEM",
        summary: `Enquiry ${enquiry.code} imported from ${ctx.fileName}: ${productInterest}`,
        occurredAt: receivedAt,
        userId: ctx.user.id,
      },
    });
    await tx.customer.updateMany({
      where: { id: customer.id, OR: [{ firstEnquiryAt: null }, { firstEnquiryAt: { gt: receivedAt } }] },
      data: { firstEnquiryAt: receivedAt },
    });
    await tx.customer.updateMany({
      where: { id: customer.id, OR: [{ lastInteractionAt: null }, { lastInteractionAt: { lt: receivedAt } }] },
      data: { lastInteractionAt: receivedAt },
    });

    return {
      row,
      status: isNew ? "created" : "added",
      message: isNew ? undefined : `Added to existing customer ${customer.code}`,
      customer,
      enquiryCode: enquiry.code,
      warnings: warnings.length ? warnings : undefined,
    } satisfies RowResult;
  });
}

/**
 * Removes what an import created: its enquiries, and customers it created that have nothing
 * else attached. Customers who existed before keep their other history.
 */
export async function undoImportAction(batchId: string): Promise<{ ok?: string; error?: string }> {
  let user: CurrentUser;
  try {
    user = await importer();
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
  const batch = await db.importBatch.findUnique({ where: { id: batchId } });
  if (!batch || batch.undoneAt) return { error: "This import was already undone." };
  if (batch.createdById !== user.id && !can(user.role, "lead:manage")) {
    return { error: "Only the person who ran this import, or an admin, can undo it." };
  }

  const result = await db.$transaction(
    async (tx) => {
      const enquiries = await tx.enquiry.findMany({
        where: { importBatchId: batchId },
        select: { id: true, _count: { select: { quotations: true, requirementSheets: true } } },
      });
      const blocked = enquiries.filter((e) => e._count.quotations || e._count.requirementSheets).map((e) => e.id);
      const removable = enquiries.filter((e) => !blocked.includes(e.id)).map((e) => e.id);
      await tx.interaction.deleteMany({ where: { enquiryId: { in: removable } } });
      await tx.leadEvent.updateMany({ where: { enquiryId: { in: removable } }, data: { enquiryId: null } });
      const removedEnquiries = (await tx.enquiry.deleteMany({ where: { id: { in: removable } } })).count;

      const customers = await tx.customer.findMany({
        where: { importBatchId: batchId },
        select: { id: true, _count: { select: { enquiries: true, orders: true, quotations: true, requirementSheets: true } } },
      });
      const orphanIds = customers
        .filter((c) => !c._count.enquiries && !c._count.orders && !c._count.quotations && !c._count.requirementSheets)
        .map((c) => c.id);
      await tx.leadEvent.updateMany({ where: { customerId: { in: orphanIds } }, data: { customerId: null } });
      const removedCustomers = (await tx.customer.deleteMany({ where: { id: { in: orphanIds } } })).count;

      await tx.importBatch.update({ where: { id: batchId }, data: { undoneAt: new Date() } });
      return { removedEnquiries, removedCustomers, kept: blocked.length, keptCustomers: customers.length - orphanIds.length };
    },
    { timeout: 60_000 },
  );

  // No refresh(): the button shows this summary in place; the list updates on the next visit.
  const kept = result.kept ? ` ${result.kept} enquir${result.kept === 1 ? "y was" : "ies were"} kept because quotations or requirement sheets were added to them.` : "";
  const keptC = result.keptCustomers ? ` ${result.keptCustomers} customer${result.keptCustomers === 1 ? " was" : "s were"} kept because they now have other activity.` : "";
  return { ok: `Removed ${result.removedEnquiries} enquiries and ${result.removedCustomers} customers.${kept}${keptC}` };
}
