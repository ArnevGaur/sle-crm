"use client";

import { useActionState, useState } from "react";
import { PRIORITY_LABELS, SOURCE_LABELS, options } from "@/lib/labels";
import type { FormState } from "@/lib/validation";
import { Alert, Button, ButtonLink, Field, cx, inputClass } from "@/components/ui";
import { CustomerFields, DuplicateOverride } from "./customer-fields";
import { CustomerPicker, type PickedCustomer } from "./customer-picker";

export type EnquiryDefaults = {
  source?: string;
  receivedAt?: string; // datetime-local value in business timezone
  productInterest?: string;
  productCategory?: string | null;
  description?: string | null;
  priority?: string;
  assignedToId?: string | null;
  nextFollowUpOn?: string | null; // YYYY-MM-DD
};

export function EnquiryForm({
  action,
  team,
  defaults,
  customer,
  allowNewCustomer,
  submitLabel,
  cancelHref,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  team: { id: string; name: string }[];
  defaults: EnquiryDefaults;
  /** Pre-selected customer (create) or the fixed customer (edit). */
  customer?: PickedCustomer | null;
  /** Create mode: show the existing/new customer switch. */
  allowNewCustomer?: boolean;
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [mode, setMode] = useState<"existing" | "new">(
    // A fresh lead is usually a new person, unless we came from a customer's page.
    (state.values?.customerMode as "existing" | "new") ?? (customer ? "existing" : "new"),
  );
  const v = (name: keyof EnquiryDefaults) => state.values?.[name] ?? defaults[name] ?? "";
  const err = (name: string) => state.fieldErrors?.[name];

  return (
    <form action={formAction} className="space-y-6">
      {state.error && <Alert>{state.error}</Alert>}

      <section className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold text-stone-800">Customer</h2>
        {allowNewCustomer ? (
          <>
            <input type="hidden" name="customerMode" value={mode} />
            <div className="mb-4 inline-flex rounded-lg border border-stone-300 p-0.5 text-sm" role="radiogroup" aria-label="Customer">
              {(["new", "existing"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => setMode(m)}
                  className={cx("rounded-md px-3 py-1.5 font-medium", mode === m ? "bg-emerald-800 text-white" : "text-stone-700 hover:bg-stone-100")}
                >
                  {m === "existing" ? "Existing customer" : "New customer"}
                </button>
              ))}
            </div>
            {mode === "existing" ? (
              <Field label="Find customer" name="customerId" error={err("customerId")} required>
                <CustomerPicker name="customerId" initial={customer} invalid={!!err("customerId")} />
              </Field>
            ) : (
              <>
                <CustomerFields state={state} showSource={false} />
                <div className="mt-4"><DuplicateOverride state={state} label="Create anyway" /></div>
              </>
            )}
          </>
        ) : (
          customer && (
            <p className="text-sm">
              <span className="font-medium text-stone-900">{customer.name}</span>{" "}
              <span className="text-stone-500">· {customer.code} · {customer.phone}</span>
            </p>
          )
        )}
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold text-stone-800">Enquiry</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Interested product(s)" name="productInterest" error={err("productInterest")} required className="sm:col-span-2">
            <input id="productInterest" name="productInterest" defaultValue={v("productInterest")} required className={inputClass} placeholder="e.g. Handwoven jute rugs, 3x5 ft" />
          </Field>
          <Field label="Product category" name="productCategory" error={err("productCategory")}>
            <input id="productCategory" name="productCategory" defaultValue={v("productCategory")} className={inputClass} />
          </Field>
          <Field label="Enquiry source" name="source" error={err("source")} required>
            <select id="source" name="source" defaultValue={v("source") || "WHATSAPP"} className={inputClass}>
              {options(SOURCE_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="Received on" name="receivedAt" error={err("receivedAt")}>
            <input id="receivedAt" name="receivedAt" type="datetime-local" defaultValue={v("receivedAt")} className={inputClass} />
          </Field>
          <Field label="Priority" name="priority" error={err("priority")} required>
            <select id="priority" name="priority" defaultValue={v("priority") || "MEDIUM"} className={inputClass}>
              {options(PRIORITY_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="Assigned to" name="assignedToId" error={err("assignedToId")}>
            <select id="assignedToId" name="assignedToId" defaultValue={v("assignedToId")} className={inputClass}>
              <option value="">Unassigned</option>
              {team.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
          <Field label="Next follow-up" name="nextFollowUpOn" error={err("nextFollowUpOn")}>
            <input id="nextFollowUpOn" name="nextFollowUpOn" type="date" defaultValue={v("nextFollowUpOn")} className={inputClass} />
          </Field>
          <Field label="Details" name="description" error={err("description")} className="sm:col-span-2">
            <textarea id="description" name="description" rows={4} defaultValue={v("description")} className={inputClass} placeholder="What the customer asked for, quantities mentioned, context…" />
          </Field>
        </div>
      </section>

      <div className="flex justify-end gap-2">
        <ButtonLink href={cancelHref} variant="secondary">Cancel</ButtonLink>
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : submitLabel}</Button>
      </div>
    </form>
  );
}
