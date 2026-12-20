"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { CampaignChannel, CustomerCategory, LeadSource } from "@/generated/prisma/enums";
import { saveCampaignAction } from "@/server/actions/marketing";
import { CATEGORY_LABELS, SOURCE_LABELS, options } from "@/lib/labels";
import {
  AUDIENCE_GROUPS,
  CHANNEL_LABELS,
  EMPTY_AUDIENCE,
  STARTERS,
  personalise,
  renderEmailHtml,
  type AudienceFilter,
  type AudienceGroup,
} from "@/lib/marketing";
import type { FormState } from "@/lib/validation";
import { Alert, Button, Card, Field, cx, inputClass } from "@/components/ui";

export type CampaignDraft = {
  id?: string;
  name: string;
  channel: CampaignChannel;
  audience: AudienceFilter;
  subject: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  waTemplate: string;
  waLanguage: string;
};

export const BLANK_CAMPAIGN: CampaignDraft = {
  name: "",
  channel: "EMAIL",
  audience: EMPTY_AUDIENCE,
  subject: "",
  body: "",
  ctaLabel: "",
  ctaUrl: "",
  waTemplate: "",
  waLanguage: "",
};

const sample = { name: "Priya Sharma" };

type Company = { name: string; address: string | null; website: string | null };

const chip = (on: boolean) =>
  cx(
    "inline-flex h-8 cursor-pointer items-center rounded-lg border px-3 text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-emerald-700",
    on ? "border-emerald-800 bg-emerald-50 text-emerald-900" : "border-stone-900/[0.14] bg-white text-stone-700 hover:bg-stone-50",
  );

export function CampaignForm({ initial, company }: { initial: CampaignDraft; company: Company }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveCampaignAction, {});
  const [d, setD] = useState<CampaignDraft>(initial);
  const set = <K extends keyof CampaignDraft>(k: K, v: CampaignDraft[K]) => setD((p) => ({ ...p, [k]: v }));
  const setAud = <K extends keyof AudienceFilter>(k: K, v: AudienceFilter[K]) => setD((p) => ({ ...p, audience: { ...p.audience, [k]: v } }));
  const err = (k: string) => state.fieldErrors?.[k];
  const isEmail = d.channel === "EMAIL";

  function applyStarter(key: string) {
    const s = STARTERS.find((x) => x.key === key);
    if (!s) return;
    if (d.body.trim() && !window.confirm("Replace the message you've written with this starter?")) return;
    setD((p) => ({
      ...p,
      name: p.name || s.name,
      subject: s.subject ?? p.subject,
      body: s.body,
      ctaLabel: s.ctaLabel ?? "",
      ctaUrl: s.ctaUrl ?? "",
    }));
  }

  // Live audience size, debounced.
  const [reach, setReach] = useState<{ matching: number; reachable: number; key: string } | null>(null);
  const audienceKey = JSON.stringify(d.audience);
  const reachKey = d.channel + audienceKey;
  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/marketing/audience?channel=${d.channel}&a=${encodeURIComponent(audienceKey)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => j && setReach({ ...j, key: d.channel + audienceKey }))
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [audienceKey, d.channel]);

  const previewHtml = useMemo(
    () =>
      renderEmailHtml({
        subject: personalise(d.subject, sample),
        body: personalise(d.body || "Your message appears here.", sample),
        ctaLabel: d.ctaLabel,
        ctaUrl: d.ctaUrl,
        logoUrl: "/sle-mark.png",
        company,
        unsubscribeUrl: "#",
      }),
    [d.subject, d.body, d.ctaLabel, d.ctaUrl, company],
  );

  return (
    <form action={action} className="grid grid-cols-1 items-start gap-6 lg:grid-cols-5">
      {d.id && <input type="hidden" name="id" value={d.id} />}
      <input type="hidden" name="channel" value={d.channel} />
      <input type="hidden" name="audience" value={audienceKey} />

      <div className="stagger space-y-6 lg:col-span-3">
        {state.error && <Alert>{state.error}</Alert>}

        <Card title="Message">
          <div className="space-y-5">
            <Field label="Campaign name" name="name" error={err("name")} hint="Only your team sees this" required>
              <input id="name" name="name" value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="Diwali gifting invite" className={inputClass} aria-invalid={!!err("name")} />
            </Field>

            <fieldset>
              <legend className="mb-1.5 text-sm text-stone-600">Send by</legend>
              <div className="inline-flex rounded-lg border border-stone-900/[0.14] bg-stone-50 p-0.5">
                {(["EMAIL", "WHATSAPP"] as const).map((ch) => (
                  <label key={ch} className={cx("flex h-8 cursor-pointer items-center rounded-md px-4 text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-emerald-700", d.channel === ch ? "bg-white text-stone-900 shadow-xs ring-1 ring-stone-900/[0.08]" : "text-stone-600 hover:text-stone-900")}>
                    <input type="radio" name="channelChoice" value={ch} checked={d.channel === ch} onChange={() => set("channel", ch)} className="sr-only" />
                    {CHANNEL_LABELS[ch]}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-stone-500">Start from</span>
              {STARTERS.filter((s) => s.channel === d.channel).map((s) => (
                <button key={s.key} type="button" onClick={() => applyStarter(s.key)} className="h-7 rounded-md border border-stone-900/[0.12] bg-white px-2.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50">
                  {s.label}
                </button>
              ))}
            </div>

            {isEmail && (
              <Field label="Subject" name="subject" error={err("subject")} required>
                <input id="subject" name="subject" value={d.subject} onChange={(e) => set("subject", e.target.value)} className={inputClass} aria-invalid={!!err("subject")} />
              </Field>
            )}

            <Field label="Message" name="body" error={err("body")} hint={<>Write <code className="rounded bg-stone-100 px-1 font-mono text-[11px] text-stone-700">{"{{name}}"}</code> where you want the person&apos;s first name</>} required>
              <textarea id="body" name="body" rows={isEmail ? 12 : 7} value={d.body} onChange={(e) => set("body", e.target.value)} className={cx(inputClass, "leading-6")} aria-invalid={!!err("body")} />
            </Field>

            {isEmail ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Button text" name="ctaLabel" error={err("ctaLabel")} hint="Optional">
                  <input id="ctaLabel" name="ctaLabel" value={d.ctaLabel} onChange={(e) => set("ctaLabel", e.target.value)} placeholder="See the collection" className={inputClass} />
                </Field>
                <Field label="Button link" name="ctaUrl" error={err("ctaUrl")}>
                  <input id="ctaUrl" name="ctaUrl" type="url" value={d.ctaUrl} onChange={(e) => set("ctaUrl", e.target.value)} placeholder="https://soullovenearth.in" className={inputClass} aria-invalid={!!err("ctaUrl")} />
                </Field>
              </div>
            ) : (
              <details className="group rounded-lg border border-stone-900/[0.08] bg-stone-50/60 px-4 py-3" open={!!d.waTemplate}>
                <summary className="cursor-pointer text-sm text-stone-700">Automatic sending (optional)</summary>
                <p className="mt-2 text-xs leading-5 text-stone-500">
                  Once the WhatsApp Business API is connected, the CRM can send this campaign by itself using a message template Meta has approved. The template&apos;s one variable is the first name.
                </p>
                <div className="mt-3 grid gap-4 sm:grid-cols-3">
                  <Field label="Approved template name" name="waTemplate" error={err("waTemplate")} className="sm:col-span-2">
                    <input id="waTemplate" name="waTemplate" value={d.waTemplate} onChange={(e) => set("waTemplate", e.target.value)} placeholder="new_collection_invite" className={cx(inputClass, "font-mono")} />
                  </Field>
                  <Field label="Language" name="waLanguage" error={err("waLanguage")}>
                    <input id="waLanguage" name="waLanguage" value={d.waLanguage} onChange={(e) => set("waLanguage", e.target.value)} placeholder="en" className={cx(inputClass, "font-mono")} />
                  </Field>
                </div>
              </details>
            )}
          </div>
        </Card>

        <Card title="Audience">
          <div className="space-y-5">
            <fieldset>
              <legend className="mb-2 text-sm text-stone-600">Who</legend>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(AUDIENCE_GROUPS) as AudienceGroup[]).map((g) => (
                  <label key={g} className={chip(d.audience.group === g)}>
                    <input type="radio" name="groupChoice" checked={d.audience.group === g} onChange={() => setAud("group", g)} className="sr-only" />
                    {AUDIENCE_GROUPS[g]}
                  </label>
                ))}
              </div>
            </fieldset>
            <MultiChips
              legend="Lead source"
              hint="Leave all off for any source"
              items={options(SOURCE_LABELS)}
              selected={d.audience.sources}
              onChange={(v) => setAud("sources", v as LeadSource[])}
            />
            <MultiChips
              legend="Customer type"
              hint="Leave all off for any type"
              items={options(CATEGORY_LABELS)}
              selected={d.audience.categories}
              onChange={(v) => setAud("categories", v as CustomerCategory[])}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="City" name="aud-city" hint="Optional">
                <input id="aud-city" value={d.audience.city} onChange={(e) => setAud("city", e.target.value)} placeholder="Mumbai" className={inputClass} />
              </Field>
              <Field label="Added on or after" name="aud-since" hint="Optional">
                <input id="aud-since" type="date" value={d.audience.addedSince} onChange={(e) => setAud("addedSince", e.target.value)} className={inputClass} />
              </Field>
            </div>
            <ReachLine reach={reach?.key === reachKey ? reach : null} channel={d.channel} />
          </div>
        </Card>

        <div className="flex items-center gap-2">
          <Button type="submit" loading={pending}>{d.id ? "Save changes" : "Save draft"}</Button>
          <Link href={d.id ? `/marketing/${d.id}` : "/marketing"} className="px-3 text-sm text-stone-600 hover:text-stone-900">Cancel</Link>
          <span className="ml-auto text-xs text-stone-500">Nothing is sent until you press Send on the next page</span>
        </div>
      </div>

      <div className="lg:sticky lg:top-8 lg:col-span-2">
        <Card title="Preview" actions={<span className="text-xs text-stone-500">As Priya would see it</span>}>
          {isEmail ? (
            <div className="-m-5 overflow-hidden rounded-b-2xl">
              <div className="border-b border-stone-900/[0.06] px-5 py-3 text-sm">
                <span className="text-stone-500">Subject </span>
                <span className="text-stone-900">{personalise(d.subject, sample) || "—"}</span>
              </div>
              <iframe title="Email preview" srcDoc={previewHtml} sandbox="" className="block h-[560px] w-full bg-[#f7f4ee]" />
            </div>
          ) : (
            <WhatsAppBubble text={personalise(d.body, sample)} />
          )}
        </Card>
      </div>
    </form>
  );
}

function MultiChips({ legend, hint, items, selected, onChange }: { legend: string; hint: string; items: { value: string; label: string }[]; selected: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm text-stone-600">
        {legend} <span className="text-xs text-stone-400">· {hint}</span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {items.map((o) => {
          const on = selected.includes(o.value);
          return (
            <label key={o.value} className={chip(on)}>
              <input type="checkbox" checked={on} onChange={() => onChange(on ? selected.filter((x) => x !== o.value) : [...selected, o.value])} className="sr-only" />
              {o.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function ReachLine({ reach, channel }: { reach: { matching: number; reachable: number } | null; channel: CampaignChannel }) {
  if (!reach) return <p className="flex h-[57px] items-end border-t border-stone-900/[0.06] pb-1 text-sm text-stone-400">Counting…</p>;
  const missing = reach.matching - reach.reachable;
  const why = channel === "EMAIL" ? "have no email address or unsubscribed" : "haven't opted in to WhatsApp";
  return (
    <div className="flex items-baseline gap-3 border-t border-stone-900/[0.06] pt-4" aria-live="polite">
      <span className="font-display text-[34px] leading-10 tabular-nums lining-nums text-stone-900">{reach.reachable.toLocaleString("en-IN")}</span>
      <span className="text-sm text-stone-600">
        {reach.reachable === 1 ? "person" : "people"} will get this
        {missing > 0 && <span className="text-stone-500"> · {missing.toLocaleString("en-IN")} more match but {why}</span>}
      </span>
    </div>
  );
}

export function WhatsAppBubble({ text }: { text: string }) {
  return (
    <div className="rounded-xl bg-[#ece5dd] p-4">
      <div className="relative max-w-[92%] rounded-lg rounded-tl-none bg-white px-3 py-2 text-sm leading-5 whitespace-pre-wrap text-stone-900 shadow-xs">
        {text || <span className="text-stone-400">Your message appears here.</span>}
        <span className="mt-1 block text-right text-[11px] text-stone-400">10:24</span>
      </div>
    </div>
  );
}
