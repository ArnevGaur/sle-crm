"use client";

import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { STAGE_LABELS } from "@/lib/labels";
import { CURRENCIES, CURRENCY_INFO, type Currency } from "@/lib/currency";
import { formatMoneyExact } from "@/lib/money";
import { lineTotals, parseDiscount, quoteTotals } from "@/lib/quote-math";
import type { EnquiryStage } from "@/generated/prisma/enums";
import type { FormState } from "@/lib/validation";
import { Alert, Button, ButtonLink, Field, cx, inputClass } from "@/components/ui";
import { CustomerPicker, type PickedCustomer } from "./customer-picker";

export type QuoteProduct = { id: string; name: string; sku: string | null; description: string | null; unitPrice: number; unitPriceAed: number | null; taxRatePct: number };

/** Catalogue price and tax rate for a currency (AED uses the AED price and UAE VAT). */
function catalogue(p: QuoteProduct, currency: Currency) {
  return currency === "AED"
    ? { price: p.unitPriceAed === null ? "" : String(p.unitPriceAed), tax: String(CURRENCY_INFO.AED.defaultRate) }
    : { price: String(p.unitPrice), tax: String(p.taxRatePct) };
}

export type QuoteLineValue = {
  productId: string | null;
  description: string;
  quantity: string;
  unitPrice: string;
  discount: string; // "500" or "10%"
  taxRatePct: string;
};

export type QuotationDefaults = {
  currency: Currency;
  enquiryId?: string | null;
  requirementSheetId?: string | null;
  issuedOn: string;
  validUntil?: string | null;
  shipping?: string | null;
  terms?: string | null;
  notes?: string | null;
  items?: QuoteLineValue[];
};

type Line = QuoteLineValue & { key: number; picker: string };

const num = (s: string) => {
  const n = Number(s.replace(/[,₹\s]/g, ""));
  return Number.isFinite(n) ? n : NaN;
};

const blank = (key: number, taxRatePct: string): Line => ({ key, picker: "", productId: null, description: "", quantity: "1", unitPrice: "", discount: "", taxRatePct });

export function QuotationForm({
  action,
  customer,
  lockCustomer,
  onPickCustomer,
  enquiries,
  sheets,
  products,
  defaults,
  submitLabel,
  cancelHref,
  approvalNote,
  defaultTerms,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  customer: PickedCustomer | null;
  lockCustomer: boolean;
  onPickCustomer?: string;
  enquiries: { id: string; code: string; productInterest: string; stage: EnquiryStage }[];
  sheets: { id: string; code: string }[];
  products: QuoteProduct[];
  defaults: QuotationDefaults;
  submitLabel: string;
  cancelHref: string;
  approvalNote?: string;
  /** Default terms per currency, swapped in when the currency changes. */
  defaultTerms: Record<Currency, string | null>;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(action, {});
  const nextKey = useRef(1000);
  const [lines, setLines] = useState<Line[]>(() =>
    defaults.items?.length ? defaults.items.map((it, i) => ({ ...it, key: i, picker: "" })) : [blank(0, String(CURRENCY_INFO[defaults.currency].defaultRate))],
  );
  const [shipping, setShipping] = useState(defaults.shipping ?? "");
  const [currency, setCurrency] = useState<Currency>((state.values?.currency as Currency) ?? defaults.currency);
  const [terms, setTerms] = useState(state.values?.terms ?? defaults.terms ?? "");
  const [switched, setSwitched] = useState(false);
  const info = CURRENCY_INFO[currency];
  const err = (name: string) => state.fieldErrors?.[name];
  const v = (name: "enquiryId" | "requirementSheetId" | "issuedOn" | "validUntil" | "notes") => state.values?.[name] ?? defaults[name] ?? "";

  const byName = new Map(products.map((p) => [p.name.toLowerCase(), p]));

  // Derived per-line numbers; invalid input shows as an inline error, not NaN.
  const computed = lines.map((l) => {
    const quantity = num(l.quantity);
    const unitPrice = num(l.unitPrice);
    const taxRatePct = num(l.taxRatePct);
    const ok = Number.isInteger(quantity) && quantity > 0 && unitPrice >= 0 && taxRatePct >= 0 && taxRatePct <= 100;
    const gross = ok ? quantity * unitPrice : 0;
    const discount = ok ? parseDiscount(l.discount, gross) : 0;
    const totals = ok && discount !== null && discount <= gross + 0.001 ? lineTotals({ quantity, unitPrice, discount, taxRatePct }) : null;
    return { quantity, unitPrice, taxRatePct, discount, totals, discountError: ok && (discount === null || discount > gross + 0.001) };
  });
  const shippingNum = shipping.trim() ? num(shipping) : 0;
  const totals = quoteTotals(
    computed.filter((c) => c.totals).map((c) => ({ quantity: c.quantity, unitPrice: c.unitPrice, discount: c.discount ?? 0, taxRatePct: c.taxRatePct })),
    Number.isFinite(shippingNum) ? shippingNum : 0,
  );

  const payload = JSON.stringify(
    lines.map((l, i) => ({
      productId: l.productId,
      description: l.description,
      quantity: l.quantity,
      unitPrice: l.unitPrice.replace(/[,₹\s]/g, ""),
      discount: computed[i].discount ?? l.discount,
      taxRatePct: l.taxRatePct,
    })),
  );

  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  function pickProduct(key: number, text: string) {
    const p = byName.get(text.trim().toLowerCase());
    if (!p) return update(key, { picker: text });
    const c = catalogue(p, currency);
    update(key, {
      picker: "",
      productId: p.id,
      description: p.description ? `${p.name}\n${p.description}` : p.name,
      unitPrice: c.price,
      taxRatePct: c.tax,
    });
  }

  function changeCurrency(next: Currency) {
    if (next === currency) return;
    const byId = new Map(products.map((p) => [p.id, p]));
    setLines((ls) =>
      ls.map((l) => {
        const p = l.productId ? byId.get(l.productId) : undefined;
        if (p) {
          const c = catalogue(p, next);
          return { ...l, unitPrice: c.price, taxRatePct: c.tax };
        }
        // Custom lines keep their price (it must be re-entered) but get a valid tax rate.
        return CURRENCY_INFO[next].rates.includes(Number(l.taxRatePct)) ? l : { ...l, taxRatePct: String(CURRENCY_INFO[next].defaultRate) };
      }),
    );
    // Swap the terms only if they haven't been customised.
    if (!terms.trim() || terms === (defaultTerms[currency] ?? "")) setTerms(defaultTerms[next] ?? "");
    setCurrency(next);
    setSwitched(true);
  }

  const blocked = computed.some((c) => c.discountError);

  return (
    <form action={formAction} className="space-y-6">
      {state.error && <Alert>{state.error}</Alert>}
      <input type="hidden" name="items" value={payload} />
      <input type="hidden" name="shipping" value={shipping} />
      <input type="hidden" name="currency" value={currency} />

      <section className="rounded-2xl border border-stone-900/[0.08] bg-white p-6">
        <h2 className="mb-4 text-sm font-medium text-stone-800">Customer</h2>
        {lockCustomer && customer ? (
          <>
            <input type="hidden" name="customerId" value={customer.id} />
            <p className="text-sm">
              <span className="font-medium text-stone-900">{customer.name}</span>{" "}
              <span className="text-stone-500">· {customer.code} · {customer.phone}</span>
            </p>
          </>
        ) : (
          <Field label="Find customer" name="customerId" error={err("customerId")} required>
            <CustomerPicker
              name="customerId"
              initial={customer}
              invalid={!!err("customerId")}
              emptyHint="No match. Add them as a lead first."
              onSelect={(c) => onPickCustomer && router.replace(c ? `${onPickCustomer}?customerId=${c.id}` : onPickCustomer)}
            />
          </Field>
        )}
        {customer && (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="For enquiry" name="enquiryId" error={err("enquiryId")}>
              <select id="enquiryId" name="enquiryId" defaultValue={v("enquiryId")} className={inputClass}>
                <option value="">Not linked</option>
                {enquiries.map((e) => (
                  <option key={e.id} value={e.id}>{e.code} · {e.productInterest.slice(0, 50)} ({STAGE_LABELS[e.stage]})</option>
                ))}
              </select>
            </Field>
            <Field label="Based on requirement sheet" name="requirementSheetId" error={err("requirementSheetId")}>
              <select id="requirementSheetId" name="requirementSheetId" defaultValue={v("requirementSheetId")} className={inputClass}>
                <option value="">None</option>
                {sheets.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
              </select>
            </Field>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-stone-900/[0.08] bg-white p-6">
        <h2 className="mb-1 text-sm font-medium text-stone-800">Currency &amp; tax</h2>
        <p className="mb-3 text-xs text-stone-500">INR quotations use Indian GST and the India letterhead; AED quotations use UAE VAT (5% standard, 0% zero-rated) and the UAE letterhead.</p>
        <div className="inline-flex rounded-lg border border-stone-300 p-0.5 text-sm" role="radiogroup" aria-label="Currency">
          {CURRENCIES.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={currency === c}
              onClick={() => changeCurrency(c)}
              className={cx("rounded-md px-3 py-1.5 font-medium", currency === c ? "bg-emerald-800 text-white" : "text-stone-700 hover:bg-stone-100")}
            >
              {CURRENCY_INFO[c].label}
            </button>
          ))}
        </div>
        {switched && <p className="mt-2 text-xs text-amber-700">Catalogue items were re-priced in {currency}. Amounts aren&apos;t converted, so check the prices of any custom items.</p>}
      </section>

      <section className="rounded-2xl border border-stone-900/[0.08] bg-white p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-medium text-stone-800">Items</h2>
          {err("items")?.[0] && <p className="text-xs text-red-600">{err("items")?.[0]}</p>}
        </div>
        <datalist id="quote-products">
          {products.map((p) => {
            const price = currency === "AED" ? p.unitPriceAed : p.unitPrice;
            return <option key={p.id} value={p.name}>{p.sku ? `${p.sku} · ` : ""}{price === null ? `no ${currency} price` : formatMoneyExact(price, currency)}</option>;
          })}
        </datalist>
        <datalist id="tax-rates">{info.rates.map((r) => <option key={r} value={r} />)}</datalist>

        <div className="space-y-4">
          {lines.map((l, i) => {
            const c = computed[i];
            const e = (f: string) => err(`items.${i}.${f}`);
            return (
              <div key={l.key} className="rounded-lg border border-stone-200 bg-stone-50/60 p-4">
                <div className="mb-3 flex flex-wrap items-center gap-3">
                  <span className="text-xs font-medium text-stone-500">Item {i + 1}</span>
                  <input
                    list="quote-products"
                    value={l.picker}
                    onChange={(ev) => pickProduct(l.key, ev.target.value)}
                    placeholder={l.productId ? "Change catalogue product…" : "Fill from catalogue…"}
                    aria-label={`Catalogue product for item ${i + 1}`}
                    className={cx(inputClass, "max-w-xs !py-1.5 text-xs")}
                  />
                  {l.productId && <span className="text-xs text-emerald-800">Linked to catalogue</span>}
                  {lines.length > 1 && (
                    <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="ml-auto text-xs font-medium text-stone-500 hover:text-red-700">
                      Remove
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-12">
                  <Field label="Description" name={`l${l.key}-desc`} error={e("description")} required className="col-span-2 sm:col-span-12">
                    <textarea id={`l${l.key}-desc`} rows={2} value={l.description} onChange={(ev) => update(l.key, { description: ev.target.value })} aria-invalid={!!e("description")} className={inputClass} />
                  </Field>
                  <Field label="Qty" name={`l${l.key}-qty`} error={e("quantity")} required className="sm:col-span-2">
                    <input id={`l${l.key}-qty`} inputMode="numeric" value={l.quantity} onChange={(ev) => update(l.key, { quantity: ev.target.value })} aria-invalid={!!e("quantity")} className={inputClass} />
                  </Field>
                  <Field label={`Unit price (${currency === "INR" ? "₹" : "AED"})`} name={`l${l.key}-price`} error={e("unitPrice")} required className="sm:col-span-3">
                    <input id={`l${l.key}-price`} inputMode="decimal" value={l.unitPrice} onChange={(ev) => update(l.key, { unitPrice: ev.target.value })} aria-invalid={!!e("unitPrice")} className={inputClass} />
                  </Field>
                  <Field
                    label="Discount"
                    name={`l${l.key}-disc`}
                    error={e("discount") ?? (c.discountError ? ["More than the line amount"] : undefined)}
                    hint={`${currency === "INR" ? "₹" : "AED"} or %`}
                    className="sm:col-span-2"
                  >
                    <input id={`l${l.key}-disc`} value={l.discount} onChange={(ev) => update(l.key, { discount: ev.target.value })} placeholder="0" aria-invalid={c.discountError || !!e("discount")} className={inputClass} />
                  </Field>
                  <Field label={`${info.tax} %`} name={`l${l.key}-tax`} error={e("taxRatePct")} required className="sm:col-span-2">
                    <input id={`l${l.key}-tax`} list="tax-rates" inputMode="decimal" value={l.taxRatePct} onChange={(ev) => update(l.key, { taxRatePct: ev.target.value })} aria-invalid={!!e("taxRatePct")} className={inputClass} />
                  </Field>
                  <div className="col-span-2 sm:col-span-3">
                    <p className="mb-1 text-sm font-medium text-stone-700">Amount</p>
                    <p className="py-2 text-right text-sm font-medium tabular-nums text-stone-900">{c.totals ? formatMoneyExact(c.totals.total, currency) : "—"}</p>
                    {c.totals && c.totals.tax > 0 && <p className="text-right text-xs text-stone-500">incl. {info.tax} {formatMoneyExact(c.totals.tax, currency)}</p>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <Button type="button" variant="secondary" className="mt-4" disabled={lines.length >= 200} onClick={() => setLines((ls) => [...ls, blank(nextKey.current++, ls.at(-1)?.taxRatePct ?? String(info.defaultRate))])}>
          + Add item
        </Button>

        <div className="mt-6 ml-auto max-w-sm space-y-1.5 text-sm">
          <Row label="Subtotal" value={formatMoneyExact(totals.subtotal, currency)} />
          {totals.discountTotal > 0 && <Row label="Discount" value={`− ${formatMoneyExact(totals.discountTotal, currency)}`} />}
          {totals.taxByRate.map((t) => <Row key={t.rate} label={`${info.tax} @ ${t.rate}% on ${formatMoneyExact(t.taxable, currency)}`} value={formatMoneyExact(t.tax, currency)} muted />)}
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="shipping-input" className="text-stone-600">Shipping / delivery</label>
            <input id="shipping-input" inputMode="decimal" value={shipping} onChange={(ev) => setShipping(ev.target.value)} placeholder="0" aria-invalid={!!err("shipping")} className={cx(inputClass, "!w-32 text-right")} />
          </div>
          {err("shipping") && <p className="text-right text-xs text-red-600">{err("shipping")?.[0]}</p>}
          <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-medium text-stone-900">
            <span>Total</span>
            <span className="tabular-nums">{formatMoneyExact(totals.grandTotal, currency)}</span>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-stone-900/[0.08] bg-white p-6">
        <h2 className="mb-4 text-sm font-medium text-stone-800">Dates &amp; terms</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Quotation date" name="issuedOn" error={err("issuedOn")} required>
            <input id="issuedOn" name="issuedOn" type="date" defaultValue={v("issuedOn")} required className={inputClass} />
          </Field>
          <Field label="Valid until" name="validUntil" error={err("validUntil")}>
            <input id="validUntil" name="validUntil" type="date" defaultValue={v("validUntil")} className={inputClass} />
          </Field>
          <Field label="Terms & conditions" name="terms" error={err("terms")} className="sm:col-span-2">
            <textarea id="terms" name="terms" rows={5} value={terms} onChange={(e) => setTerms(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Note to customer" name="notes" error={err("notes")} className="sm:col-span-2" hint="Printed on the quotation, e.g. lead time or packaging details.">
            <textarea id="notes" name="notes" rows={3} defaultValue={v("notes")} className={inputClass} />
          </Field>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {approvalNote && <p className="mr-auto text-xs text-stone-500">{approvalNote}</p>}
        <ButtonLink href={cancelHref} variant="secondary">Cancel</ButtonLink>
        <Button type="submit" loading={pending} disabled={blocked}>{pending ? "Saving…" : submitLabel}</Button>
      </div>
    </form>
  );
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className={cx("flex justify-between gap-4", muted ? "text-stone-500" : "text-stone-700")}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
