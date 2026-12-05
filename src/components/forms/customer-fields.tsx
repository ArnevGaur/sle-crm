"use client";

import { CATEGORY_LABELS, options } from "@/lib/labels";
import { Field, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/validation";

export type CustomerDefaults = Partial<Record<string, string | boolean | null>>;

/**
 * Customer input fields, shared by the customer form and the "new customer" path
 * of the enquiry form. `showSource` is off in the enquiry form because the
 * enquiry's own source is used.
 */
export function CustomerFields({
  state,
  defaults = {},
  showSource = true,
  sourceOptions,
}: {
  state: FormState;
  defaults?: CustomerDefaults;
  showSource?: boolean;
  sourceOptions?: { value: string; label: string }[];
}) {
  const v = (name: string) => state.values?.[name] ?? (defaults[name] as string | undefined) ?? "";
  const checked = (name: string) => (state.values ? state.values[name] === "on" : !!defaults[name]);
  const err = (name: string) => state.fieldErrors?.[name];
  const text = (name: string, label: string, opts: { required?: boolean; type?: string; placeholder?: string; className?: string; autoComplete?: string } = {}) => (
    <Field label={label} name={name} error={err(name)} required={opts.required} className={opts.className}>
      <input
        id={name}
        name={name}
        type={opts.type ?? "text"}
        defaultValue={v(name)}
        required={opts.required}
        placeholder={opts.placeholder}
        autoComplete={opts.autoComplete ?? "off"}
        aria-invalid={!!err(name)}
        className={inputClass}
      />
    </Field>
  );

  return (
    <div className="space-y-6">
      <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold text-stone-800">Contact</legend>
        {text("name", "Customer name", { required: true })}
        {text("phone", "Phone", { required: true, type: "tel", placeholder: "+91 98xxxxxxxx" })}
        {text("email", "Email", { type: "email" })}
        {text("altPhone", "Alternate phone", { type: "tel" })}
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold text-stone-800">Business &amp; classification</legend>
        <Field label="Customer category" name="category" error={err("category")} required>
          <select id="category" name="category" defaultValue={v("category") || "INDIVIDUAL"} className={inputClass}>
            {options(CATEGORY_LABELS).map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </Field>
        {showSource && sourceOptions && (
          <Field label="Enquiry source" name="source" error={err("source")} required hint="How this customer first found SLE">
            <select id="source" name="source" defaultValue={v("source") || "OTHER"} className={inputClass}>
              {sourceOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </Field>
        )}
        {text("businessName", "Business name")}
        {text("gstin", "GSTIN")}
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-6">
        <legend className="mb-3 text-sm font-semibold text-stone-800">Address</legend>
        {text("addressLine", "Address", { className: "sm:col-span-6" })}
        {text("city", "City", { className: "sm:col-span-2" })}
        {text("state", "State", { className: "sm:col-span-2" })}
        {text("pincode", "PIN code", { className: "sm:col-span-2" })}
        {text("country", "Country", { className: "sm:col-span-3" })}
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-3 text-sm font-semibold text-stone-800">Notes &amp; consent</legend>
        <Field label="Notes" name="notes" error={err("notes")}>
          <textarea id="notes" name="notes" rows={3} defaultValue={v("notes")} className={inputClass} />
        </Field>
        <div className="flex flex-wrap gap-6 text-sm text-stone-700">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="whatsappOptIn" defaultChecked={checked("whatsappOptIn")} className="size-4 accent-emerald-800" />
            Agreed to WhatsApp updates
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="emailOptIn" defaultChecked={checked("emailOptIn")} className="size-4 accent-emerald-800" />
            Agreed to email updates
          </label>
        </div>
      </fieldset>
    </div>
  );
}

export function DuplicateOverride({ state, label }: { state: FormState; label: string }) {
  if (!state.fieldErrors?.phone?.includes("Phone number already on file")) return null;
  return (
    <label className="flex items-center gap-2 text-sm text-stone-700">
      <input type="checkbox" name="allowDuplicate" value="1" className="size-4 accent-emerald-800" />
      {label}
      {state.values?.duplicateId && (
        <a href={`/customers/${state.values.duplicateId}`} target="_blank" className="text-emerald-800 underline">
          View existing record
        </a>
      )}
    </label>
  );
}
