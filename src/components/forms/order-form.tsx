"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/lib/validation";
import { PAYMENT_METHOD_LABELS, options } from "@/lib/labels";
import { formatMoneyExact } from "@/lib/money";
import { Alert, Button, ButtonLink, Field, inputClass } from "@/components/ui";

type Props = {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  quotationId: string;
  quotationHref: string;
  currency: string;
  orderValue: number;
  canRecordPayment: boolean;
  defaults: { orderedOn: string; deliveryAddress: string };
};

export function OrderForm(p: Props) {
  const [state, formAction, pending] = useActionState(p.action, {});
  const v = (k: string, d = "") => state.values?.[k] ?? d;
  const err = (k: string) => state.fieldErrors?.[k];
  const [advance, setAdvance] = useState(v("advanceAmount"));
  const adv = Number(advance.replace(/[,\s₹]/g, "")) || 0;

  return (
    <form action={formAction} className="space-y-6">
      {state.error && <Alert>{state.error}</Alert>}
      <input type="hidden" name="quotationId" value={p.quotationId} />

      <section className="grid grid-cols-1 gap-4 rounded-2xl border border-stone-900/[0.08] bg-white p-6 sm:grid-cols-2">
        <h2 className="text-sm font-medium text-stone-900 sm:col-span-2">Order and delivery</h2>
        <Field label="Order date" name="orderedOn" error={err("orderedOn")} required>
          <input id="orderedOn" name="orderedOn" type="date" defaultValue={v("orderedOn", p.defaults.orderedOn)} required className={inputClass} />
        </Field>
        <Field label="Expected delivery" name="expectedDeliveryOn" error={err("expectedDeliveryOn")}>
          <input id="expectedDeliveryOn" name="expectedDeliveryOn" type="date" defaultValue={v("expectedDeliveryOn")} className={inputClass} />
        </Field>
        <Field label="Delivery address" name="deliveryAddress" error={err("deliveryAddress")} className="sm:col-span-2" hint="Filled from the customer record. Change it if this order ships elsewhere.">
          <textarea id="deliveryAddress" name="deliveryAddress" rows={3} defaultValue={v("deliveryAddress", p.defaults.deliveryAddress)} className={inputClass} />
        </Field>
        <Field label="Notes for the team" name="notes" error={err("notes")} className="sm:col-span-2">
          <textarea id="notes" name="notes" rows={3} defaultValue={v("notes")} placeholder="Packing, branding, production notes" className={inputClass} />
        </Field>
      </section>

      {p.canRecordPayment ? (
        <section className="grid grid-cols-1 gap-4 rounded-2xl border border-stone-900/[0.08] bg-white p-6 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <h2 className="text-sm font-medium text-stone-900">Advance received</h2>
            <p className="mt-1 text-xs text-stone-500">Optional. Leave empty if no advance has come in yet; you can record payments on the order later.</p>
          </div>
          <Field label={`Amount (${p.currency})`} name="advanceAmount" error={err("advanceAmount")} hint={adv > 0 ? `${formatMoneyExact(Math.max(0, p.orderValue - adv), p.currency)} will remain due` : `Order value ${formatMoneyExact(p.orderValue, p.currency)}`}>
            <input id="advanceAmount" name="advanceAmount" inputMode="decimal" value={advance} onChange={(e) => setAdvance(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Paid by" name="advanceMethod" error={err("advanceMethod")}>
            <select id="advanceMethod" name="advanceMethod" defaultValue={v("advanceMethod")} className={inputClass}>
              <option value="">Choose</option>
              {options(PAYMENT_METHOD_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="Date received" name="advancePaidOn" error={err("advancePaidOn")} hint="Defaults to the order date">
            <input id="advancePaidOn" name="advancePaidOn" type="date" defaultValue={v("advancePaidOn")} className={inputClass} />
          </Field>
          <Field label="Reference" name="advanceReference" error={err("advanceReference")} hint="UTR, UPI or cheque number">
            <input id="advanceReference" name="advanceReference" defaultValue={v("advanceReference")} className={inputClass} />
          </Field>
        </section>
      ) : (
        <p className="text-sm text-stone-500">Accounts records payments against the order once it is created.</p>
      )}

      <div className="flex gap-2">
        <Button type="submit" loading={pending}>{pending ? "Creating…" : "Create order"}</Button>
        <ButtonLink href={p.quotationHref} variant="ghost">Cancel</ButtonLink>
      </div>
    </form>
  );
}
