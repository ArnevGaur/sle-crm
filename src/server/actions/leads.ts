"use server";

import { refresh } from "next/cache";
import { requireActionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  exchangeSignupCode,
  graph,
  listRecentLeads,
  meta,
  metaApiReady,
  subscribePage,
  whatsappSignupReady,
} from "@/server/leads/meta";
import { processLeadEvent, processPendingLeads, recordLeadEvent } from "@/server/leads/intake";

export type LeadActionState = { ok?: string; error?: string };

async function guard(): Promise<LeadActionState | null> {
  try {
    await requireActionUser("lead:manage");
    return null;
  } catch {
    return { error: "You don't have access to lead capture." };
  }
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

export async function processPendingAction(): Promise<LeadActionState> {
  const denied = await guard();
  if (denied) return denied;
  const n = await processPendingLeads(50);
  refresh();
  return { ok: n ? `Processed ${n} waiting lead${n === 1 ? "" : "s"}.` : "Nothing was waiting." };
}

export async function retryLeadAction(id: string): Promise<LeadActionState> {
  const denied = await guard();
  if (denied) return denied;
  // A manual retry gets a fresh set of attempts.
  await db.leadEvent.updateMany({ where: { id, status: { in: ["FAILED", "PENDING"] } }, data: { attempts: 0, status: "FAILED" } });
  await processLeadEvent(id);
  refresh();
  const event = await db.leadEvent.findUnique({ where: { id }, select: { status: true, error: true } });
  return event?.status === "FAILED" ? { error: event.error ?? "Failed again" } : { ok: "Done." };
}

export async function metaSubscribeAction(): Promise<LeadActionState> {
  const denied = await guard();
  if (denied) return denied;
  if (!metaApiReady() || !meta.pageId) return { error: "Set META_APP_SECRET, META_ACCESS_TOKEN and META_PAGE_ID first." };
  try {
    const pageName = await subscribePage(meta.pageId);
    refresh();
    return { ok: `“${pageName}” now sends new leads to the CRM.` };
  } catch (e) {
    return { error: errorText(e) };
  }
}

export async function metaImportAction(_prev: LeadActionState, formData: FormData): Promise<LeadActionState> {
  const denied = await guard();
  if (denied) return denied;
  if (!metaApiReady() || !meta.pageId) return { error: "Set META_APP_SECRET, META_ACCESS_TOKEN and META_PAGE_ID first." };
  const days = Math.min(90, Math.max(1, Number(formData.get("days")) || 7));
  try {
    const leads = await listRecentLeads(meta.pageId, new Date(Date.now() - days * 86400_000));
    let added = 0;
    for (const lead of leads) {
      const id = await recordLeadEvent("META", lead.id, { kind: "meta-lead", pageId: meta.pageId, lead });
      if (id) {
        added++;
        await processLeadEvent(id);
      }
    }
    refresh();
    return {
      ok: `Found ${leads.length} lead${leads.length === 1 ? "" : "s"} from the last ${days} days; ${added} were new to the CRM.`,
    };
  } catch (e) {
    return { error: errorText(e) };
  }
}

export type WhatsAppConnection = {
  wabaId: string;
  phoneNumberId: string;
  displayPhone: string | null;
  verifiedName: string | null;
  connectedAt: string;
};

/**
 * Finishes Embedded Signup: exchanges the one-time code, subscribes our app to the
 * WhatsApp Business Account's webhooks, and remembers which number is connected.
 */
export async function connectWhatsAppAction(input: { code: string; wabaId: string; phoneNumberId: string }): Promise<LeadActionState> {
  const denied = await guard();
  if (denied) return denied;
  if (!whatsappSignupReady()) return { error: "Set META_APP_ID and META_WA_CONFIG_ID first." };
  const ids = /^\d{5,30}$/;
  if (!input.code || !ids.test(input.wabaId) || !ids.test(input.phoneNumberId)) {
    return { error: "Meta didn't return the WhatsApp account details. Please try again." };
  }
  try {
    const token = await exchangeSignupCode(input.code);
    await graph(`${input.wabaId}/subscribed_apps`, token, { method: "POST" });
    const phone = await graph<{ display_phone_number?: string; verified_name?: string }>(input.phoneNumberId, token, {
      params: { fields: "display_phone_number,verified_name" },
    }).catch(() => ({}) as { display_phone_number?: string; verified_name?: string });
    const value: WhatsAppConnection = {
      wabaId: input.wabaId,
      phoneNumberId: input.phoneNumberId,
      displayPhone: phone.display_phone_number ?? null,
      verifiedName: phone.verified_name ?? null,
      connectedAt: new Date().toISOString(),
    };
    await db.appSetting.upsert({ where: { key: "whatsapp" }, create: { key: "whatsapp", value }, update: { value } });
    refresh();
    return { ok: `WhatsApp ${value.displayPhone ?? ""} is connected. New messages will appear in the CRM.` };
  } catch (e) {
    return { error: errorText(e) };
  }
}
