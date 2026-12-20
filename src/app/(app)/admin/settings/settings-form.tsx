"use client";

import { useActionToast } from "@/components/toast";
import { useActionState } from "react";
import type { CompanySettings } from "@/lib/validation";
import { saveCompanySettingsAction } from "@/server/actions/settings";
import { Alert, Button, Field, inputClass } from "@/components/ui";

export function SettingsForm({ settings }: { settings: CompanySettings }) {
  const [state, action, pending] = useActionState(saveCompanySettingsAction, {});
  useActionToast(state, "Settings saved");
  const v = (k: keyof CompanySettings) => state.values?.[k] ?? String(settings[k] ?? "");
  const err = (k: string) => state.fieldErrors?.[k];
  const text = (k: keyof CompanySettings, label: string, props: { className?: string; placeholder?: string; required?: boolean } = {}) => (
    <Field label={label} name={k} error={err(k)} required={props.required} className={props.className}>
      <input id={k} name={k} defaultValue={v(k)} placeholder={props.placeholder} className={inputClass} />
    </Field>
  );
  return (
    <form action={action} className="space-y-6">
      {state.error && <Alert>{state.error}</Alert>}
      <section className="rounded-2xl border border-stone-900/[0.08] bg-white p-6">
        <h2 className="mb-1 text-sm font-medium text-stone-800">India letterhead (INR quotations)</h2>
        <p className="mb-4 text-xs text-stone-500">Printed at the top of every quotation. The state decides whether GST is shown as CGST + SGST (same state as the customer) or IGST.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {text("name", "Business name", { required: true, className: "sm:col-span-2" })}
          {text("addressLine", "Address", { className: "sm:col-span-2" })}
          {text("city", "City")}
          {text("state", "State", { placeholder: "e.g. Maharashtra" })}
          {text("pincode", "PIN code")}
          {text("gstin", "GSTIN")}
          {text("phone", "Phone")}
          {text("email", "Email")}
          {text("website", "Website", { className: "sm:col-span-2" })}
        </div>
      </section>
      <section className="rounded-2xl border border-stone-900/[0.08] bg-white p-6">
        <h2 className="mb-1 text-sm font-medium text-stone-800">UAE letterhead (AED quotations)</h2>
        <p className="mb-4 text-xs text-stone-500">Used on quotations in AED, which show UAE VAT and a TRN. Leave a field empty to use the India details above.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {text("uaeName", "Business name in the UAE", { className: "sm:col-span-2" })}
          {text("uaeAddressLine", "Address", { className: "sm:col-span-2" })}
          {text("uaeCity", "City / Emirate", { placeholder: "e.g. Dubai" })}
          {text("uaeTrn", "TRN (VAT registration)", { placeholder: "15 digits" })}
          {text("uaePhone", "Phone")}
          {text("uaeEmail", "Email")}
          <Field label="Bank details for AED payments" name="uaeBankDetails" error={err("uaeBankDetails")} className="sm:col-span-2">
            <textarea id="uaeBankDetails" name="uaeBankDetails" rows={4} defaultValue={v("uaeBankDetails")} className={inputClass} placeholder={"Account name\nBank\nIBAN\nSWIFT"} />
          </Field>
          <Field label="Terms for AED quotations" name="uaeTerms" error={err("uaeTerms")} className="sm:col-span-2" hint="Leave empty to use standard AED wording.">
            <textarea id="uaeTerms" name="uaeTerms" rows={5} defaultValue={v("uaeTerms")} className={inputClass} />
          </Field>
        </div>
      </section>
      <section className="rounded-2xl border border-stone-900/[0.08] bg-white p-6">
        <h2 className="mb-4 text-sm font-medium text-stone-800">Quotation defaults</h2>
        <div className="grid grid-cols-1 gap-4">
          <Field label="Valid for (days)" name="validityDays" error={err("validityDays")} required className="max-w-40">
            <input id="validityDays" name="validityDays" type="number" min={1} max={365} defaultValue={v("validityDays")} className={inputClass} />
          </Field>
          <Field label="Default terms & conditions (INR)" name="defaultTerms" error={err("defaultTerms")} hint="One per line. Copied into each new quotation, where it can be edited.">
            <textarea id="defaultTerms" name="defaultTerms" rows={6} defaultValue={v("defaultTerms")} className={inputClass} />
          </Field>
          <Field label="Bank details for INR payments" name="bankDetails" error={err("bankDetails")} hint="Shown at the bottom of quotations.">
            <textarea id="bankDetails" name="bankDetails" rows={4} defaultValue={v("bankDetails")} className={inputClass} placeholder={"Account name\nBank, branch\nA/c no.\nIFSC\nUPI ID"} />
          </Field>
        </div>
      </section>
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>{pending ? "Saving…" : "Save settings"}</Button>
      </div>
    </form>
  );
}
