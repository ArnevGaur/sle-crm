"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { STAGE_LABELS } from "@/lib/labels";
import type { EnquiryStage } from "@/generated/prisma/enums";
import type { RequirementSaveResult } from "@/server/actions/requirements";
import { Alert, Button, ButtonLink, Field, cx, inputClass } from "@/components/ui";
import { CustomerPicker, type PickedCustomer } from "./customer-picker";
import { ACCEPT_FILES, formatBytes, uploadToSheet } from "./upload";

export type RequirementItemValue = {
  productName: string;
  productCategory: string;
  quantity: string;
  specifications: string;
};

export type RequirementDefaults = {
  enquiryId?: string | null;
  customization?: string | null;
  deliveryLocation?: string | null;
  expectedDeliveryOn?: string | null; // YYYY-MM-DD
  budget?: string | null;
  remarks?: string | null;
  items?: RequirementItemValue[];
};

type Item = RequirementItemValue & { key: number };
type Product = { name: string; category: string | null };
type Pending = { key: number; file: File; preview: string | null };

const blankItem = (key: number): Item => ({ key, productName: "", productCategory: "", quantity: "1", specifications: "" });

export function RequirementForm({
  action,
  customer,
  lockCustomer,
  onPickCustomer,
  enquiries,
  products,
  defaults,
  allowFiles,
  submitLabel,
  cancelHref,
}: {
  action: (formData: FormData) => Promise<RequirementSaveResult>;
  customer: PickedCustomer | null;
  /** True when editing or creating from an enquiry: the customer is fixed. */
  lockCustomer: boolean;
  onPickCustomer?: string; // base URL; picking a customer reloads with ?customerId=
  enquiries: { id: string; code: string; productInterest: string; stage: EnquiryStage }[];
  products: Product[];
  defaults: RequirementDefaults;
  allowFiles: boolean;
  submitLabel: string;
  cancelHref: string;
}) {
  const router = useRouter();
  // Initial rows are keyed 0..n-1 (max 100); keys made later start above that.
  const nextKey = useRef(1000);
  const newKey = () => nextKey.current++;
  const [items, setItems] = useState<Item[]>(() =>
    defaults.items?.length ? defaults.items.map((it, i) => ({ ...it, key: i })) : [blankItem(0)],
  );
  const [files, setFiles] = useState<Pending[]>([]);
  const [state, setState] = useState<RequirementSaveResult>({});
  const [progress, setProgress] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; errors: string[] } | null>(null);
  const [pending, startTransition] = useTransition();
  const busy = pending || progress !== null;

  const err = (name: string) => state.fieldErrors?.[name];
  const v = (name: keyof Omit<RequirementDefaults, "items">) => state.values?.[name] ?? defaults[name] ?? "";
  const productByName = new Map(products.map((p) => [p.name.toLowerCase(), p]));

  const update = (key: number, patch: Partial<RequirementItemValue>) =>
    setItems((rows) =>
      rows.map((r) => {
        if (r.key !== key) return r;
        const next = { ...r, ...patch };
        // Picking a catalogue product fills in its category if none was typed.
        if (patch.productName !== undefined && !r.productCategory) {
          const p = productByName.get(patch.productName.trim().toLowerCase());
          if (p?.category) next.productCategory = p.category;
        }
        return next;
      }),
    );

  function addFiles(list: FileList | null) {
    if (!list) return;
    const added = Array.from(list).map((file) => ({
      key: newKey(),
      file,
      preview: /^image\/(jpeg|png|webp|gif)$/.test(file.type) ? URL.createObjectURL(file) : null,
    }));
    setFiles((f) => [...f, ...added].slice(0, 40));
  }

  function removeFile(key: number) {
    setFiles((f) => {
      const gone = f.find((x) => x.key === key);
      if (gone?.preview) URL.revokeObjectURL(gone.preview);
      return f.filter((x) => x.key !== key);
    });
  }

  function submit(formData: FormData) {
    formData.set(
      "items",
      JSON.stringify(items.map(({ productName, productCategory, quantity, specifications }) => ({ productName, productCategory, quantity, specifications }))),
    );
    startTransition(async () => {
      const result = await action(formData);
      setState(result);
      if (!result.ok || !result.id) {
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      const errors: string[] = [];
      for (let i = 0; i < files.length; i++) {
        setProgress(`Uploading file ${i + 1} of ${files.length}…`);
        const r = await uploadToSheet(result.id, files[i].file);
        if (!r.ok) errors.push(`${files[i].file.name}: ${r.error}`);
      }
      setProgress(null);
      if (errors.length) {
        setFailed({ id: result.id, errors });
        return;
      }
      router.push(`/requirements/${result.id}`);
    });
  }

  if (failed) {
    return (
      <div className="space-y-4">
        <Alert>
          The requirement sheet was saved, but {failed.errors.length === 1 ? "one file" : `${failed.errors.length} files`} couldn&apos;t be uploaded:
          <ul className="mt-2 list-disc pl-5">{failed.errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </Alert>
        <ButtonLink href={`/requirements/${failed.id}`}>Open the sheet</ButtonLink>
      </div>
    );
  }

  return (
    <form action={submit} className="space-y-6">
      {state.error && <Alert>{state.error}</Alert>}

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
          <Field label="For enquiry" name="enquiryId" error={err("enquiryId")} className="mt-4 max-w-xl" hint={enquiries.length === 0 ? "This customer has no enquiries yet." : undefined}>
            <select id="enquiryId" name="enquiryId" defaultValue={v("enquiryId")} className={inputClass}>
              <option value="">Not linked to an enquiry</option>
              {enquiries.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.code} · {e.productInterest.slice(0, 60)} ({STAGE_LABELS[e.stage]})
                </option>
              ))}
            </select>
          </Field>
        )}
      </section>

      <section className="rounded-2xl border border-stone-900/[0.08] bg-white p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-medium text-stone-800">Products required</h2>
          {err("items")?.[0] && <p className="text-xs text-red-600">{err("items")?.[0]}</p>}
        </div>
        <datalist id="product-catalogue">
          {products.map((p) => <option key={p.name} value={p.name} />)}
        </datalist>
        <div className="space-y-4">
          {items.map((item, i) => (
            <div key={item.key} className="rounded-lg border border-stone-200 bg-stone-50/60 p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-medium text-stone-500">Product {i + 1}</span>
                {items.length > 1 && (
                  <button type="button" onClick={() => setItems((rows) => rows.filter((r) => r.key !== item.key))} className="text-xs font-medium text-stone-500 hover:text-red-700">
                    Remove
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
                <Field label="Product name" name={`item-${item.key}-name`} error={err(`items.${i}.productName`)} required className="sm:col-span-3">
                  <input
                    id={`item-${item.key}-name`}
                    list="product-catalogue"
                    value={item.productName}
                    onChange={(e) => update(item.key, { productName: e.target.value })}
                    aria-invalid={!!err(`items.${i}.productName`)}
                    className={inputClass}
                    placeholder="Pick from catalogue or type"
                  />
                </Field>
                <Field label="Category" name={`item-${item.key}-cat`} error={err(`items.${i}.productCategory`)} className="sm:col-span-2">
                  <input id={`item-${item.key}-cat`} value={item.productCategory} onChange={(e) => update(item.key, { productCategory: e.target.value })} className={inputClass} />
                </Field>
                <Field label="Quantity" name={`item-${item.key}-qty`} error={err(`items.${i}.quantity`)} required>
                  <input
                    id={`item-${item.key}-qty`}
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    value={item.quantity}
                    onChange={(e) => update(item.key, { quantity: e.target.value })}
                    aria-invalid={!!err(`items.${i}.quantity`)}
                    className={inputClass}
                  />
                </Field>
                <Field label="Specifications" name={`item-${item.key}-spec`} error={err(`items.${i}.specifications`)} className="sm:col-span-6">
                  <textarea
                    id={`item-${item.key}-spec`}
                    rows={2}
                    value={item.specifications}
                    onChange={(e) => update(item.key, { specifications: e.target.value })}
                    className={inputClass}
                    placeholder="Size, material, colour, finish, packaging…"
                  />
                </Field>
              </div>
            </div>
          ))}
        </div>
        <Button type="button" variant="secondary" className="mt-4" onClick={() => setItems((rows) => [...rows, blankItem(newKey())])} disabled={items.length >= 100}>
          + Add another product
        </Button>
      </section>

      <section className="rounded-2xl border border-stone-900/[0.08] bg-white p-6">
        <h2 className="mb-4 text-sm font-medium text-stone-800">Order details</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Customisation" name="customization" error={err("customization")} className="sm:col-span-2">
            <textarea id="customization" name="customization" rows={3} defaultValue={v("customization")} className={inputClass} placeholder="Logo printing, branding, custom sizes or colours, gift notes…" />
          </Field>
          <Field label="Delivery location" name="deliveryLocation" error={err("deliveryLocation")} className="sm:col-span-2">
            <input id="deliveryLocation" name="deliveryLocation" defaultValue={v("deliveryLocation")} className={inputClass} placeholder="City / full address" />
          </Field>
          <Field label="Expected delivery by" name="expectedDeliveryOn" error={err("expectedDeliveryOn")}>
            <input id="expectedDeliveryOn" name="expectedDeliveryOn" type="date" defaultValue={v("expectedDeliveryOn")} className={inputClass} />
          </Field>
          <Field label="Budget" name="budget" error={err("budget")} hint="If the customer mentioned one, in their currency (₹ or AED)">
            <input id="budget" name="budget" inputMode="decimal" defaultValue={v("budget")} className={inputClass} placeholder="e.g. 50000" />
          </Field>
          <Field label="Additional remarks" name="remarks" error={err("remarks")} className="sm:col-span-2">
            <textarea id="remarks" name="remarks" rows={3} defaultValue={v("remarks")} className={inputClass} />
          </Field>
        </div>
      </section>

      {allowFiles && (
        <section className="rounded-2xl border border-stone-900/[0.08] bg-white p-6">
          <h2 className="mb-1 text-sm font-medium text-stone-800">Photos &amp; files</h2>
          <p className="mb-4 text-xs text-stone-500">Reference photos, sketches, sample designs or spec documents. Photos are resized automatically; other files up to 4 MB each.</p>
          {files.length > 0 && (
            <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {files.map((f) => (
                <li key={f.key} className="relative overflow-hidden rounded-lg border border-stone-200 bg-stone-50">
                  {f.preview ? (
                    // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
                    <img src={f.preview} alt="" className="h-28 w-full object-cover" />
                  ) : (
                    <div className="flex h-28 items-center justify-center text-xs font-medium text-stone-400">{f.file.name.split(".").pop()}</div>
                  )}
                  <div className="px-2 py-1.5 text-xs">
                    <p className="truncate text-stone-800">{f.file.name}</p>
                    <p className="text-stone-500">{formatBytes(f.file.size)}</p>
                  </div>
                  <button type="button" onClick={() => removeFile(f.key)} aria-label={`Remove ${f.file.name}`} className="absolute top-1 right-1 rounded-full bg-white/90 px-2 py-0.5 text-xs font-medium text-stone-700 shadow hover:text-red-700">
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className={cx("inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-stone-300 px-4 py-3 text-sm font-medium text-stone-700 hover:bg-stone-50")}>
            <input type="file" multiple accept={ACCEPT_FILES} className="sr-only" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            + Add photos or files
          </label>
        </section>
      )}

      <div className="flex items-center justify-end gap-3">
        {progress && <span className="text-sm text-stone-600" role="status">{progress}</span>}
        <ButtonLink href={cancelHref} variant="secondary">Cancel</ButtonLink>
        <Button type="submit" loading={busy}>{busy ? "Saving…" : submitLabel}</Button>
      </div>
    </form>
  );
}
