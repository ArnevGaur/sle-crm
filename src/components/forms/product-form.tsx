"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/lib/validation";
import { GST_RATES } from "@/lib/labels";
import { Alert, Button, ButtonLink, Field, inputClass } from "@/components/ui";
import { LineImage } from "./line-image";

export type ProductDefaults = { name?: string; sku?: string | null; category?: string | null; description?: string | null; unitPrice?: string; unitPriceAed?: string | null; taxRatePct?: string; imageUrl?: string | null; active?: boolean };

export function ProductForm({ action, defaults, submitLabel }: { action: (prev: FormState, fd: FormData) => Promise<FormState>; defaults: ProductDefaults; submitLabel: string }) {
  const [state, formAction, pending] = useActionState(action, {});
  const v = (k: Exclude<keyof ProductDefaults, "active">) => state.values?.[k] ?? defaults[k] ?? "";
  const err = (k: string) => state.fieldErrors?.[k];
  const active = state.values ? state.values.active === "on" : (defaults.active ?? true);
  const [imageUrl, setImageUrl] = useState<string | null>(state.values?.imageUrl || defaults.imageUrl || null);
  return (
    <form action={formAction} className="space-y-6">
      {state.error && <Alert>{state.error}</Alert>}
      <input type="hidden" name="imageUrl" value={imageUrl ?? ""} />
      <section className="grid grid-cols-1 gap-4 rounded-2xl border border-stone-900/[0.08] bg-white p-6 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <p className="mb-1.5 text-sm font-medium text-stone-700">Photo</p>
          <div className="flex items-start gap-4">
            <LineImage value={imageUrl} onChange={setImageUrl} label="this product" />
            <p className="max-w-sm text-xs text-stone-500">Shown in the product search and on quotations that include this product. Shopify products already have their main photo.</p>
          </div>
          {err("imageUrl") && <p className="mt-1 text-xs text-red-600">{err("imageUrl")?.[0]}</p>}
        </div>
        <Field label="Product name" name="name" error={err("name")} required className="sm:col-span-2">
          <input id="name" name="name" defaultValue={v("name")} required className={inputClass} />
        </Field>
        <Field label="SKU / code" name="sku" error={err("sku")}>
          <input id="sku" name="sku" defaultValue={v("sku")} className={inputClass} />
        </Field>
        <Field label="Category" name="category" error={err("category")}>
          <input id="category" name="category" defaultValue={v("category")} className={inputClass} />
        </Field>
        <Field label="Price per unit (₹, before GST)" name="unitPrice" error={err("unitPrice")} required>
          <input id="unitPrice" name="unitPrice" inputMode="decimal" defaultValue={v("unitPrice")} required className={inputClass} />
        </Field>
        <Field label="GST % (India)" name="taxRatePct" error={err("taxRatePct")} required>
          <input id="taxRatePct" name="taxRatePct" list="gst-rates" inputMode="decimal" defaultValue={v("taxRatePct") || "12"} className={inputClass} />
          <datalist id="gst-rates">{GST_RATES.map((r) => <option key={r} value={r} />)}</datalist>
        </Field>
        <Field label="Price per unit (AED, before VAT)" name="unitPriceAed" error={err("unitPriceAed")} hint="Optional. Used on AED (UAE) quotations, where 5% VAT applies by default.">
          <input id="unitPriceAed" name="unitPriceAed" inputMode="decimal" defaultValue={v("unitPriceAed")} className={inputClass} />
        </Field>
        <Field label="Description" name="description" error={err("description")} className="sm:col-span-2" hint="Used as the default line description on quotations.">
          <textarea id="description" name="description" rows={3} defaultValue={v("description")} className={inputClass} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-stone-700 sm:col-span-2">
          <input type="checkbox" name="active" defaultChecked={active} className="size-4 rounded border-stone-300" />
          Active (offered when building quotations)
        </label>
      </section>
      <div className="flex justify-end gap-2">
        <ButtonLink href="/products" variant="secondary">Cancel</ButtonLink>
        <Button type="submit" loading={pending}>{pending ? "Saving…" : submitLabel}</Button>
      </div>
    </form>
  );
}
