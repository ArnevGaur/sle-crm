import Image from "next/image";
import { formatMoneyExact } from "@/lib/money";
import { formatDbDate } from "@/lib/time";
import { amountInWords, taxRows, type QuoteDoc } from "@/lib/quote-doc";
import { imageSrc } from "@/lib/quote-image";

/** On-screen quotation, laid out like the PDF. */
export function QuotationDocument({ doc, shareToken }: { doc: QuoteDoc; shareToken?: string }) {
  const co = doc.company;
  const coAddress = co.address;
  const money = (v: number) => formatMoneyExact(v, doc.currency);
  const taxCol = doc.taxMode === "vat" ? "VAT" : "GST";
  const hasDiscount = doc.items.some((i) => i.discount > 0);
  return (
    <article className="animate-rise rounded-2xl border border-stone-900/[0.08] bg-white p-6 text-sm text-stone-800 shadow-[0_1px_2px_rgba(31,27,22,0.04),0_8px_24px_-12px_rgba(31,27,22,0.12)] sm:p-10">
      <header className="flex flex-wrap items-start justify-between gap-6 border-b border-stone-900/[0.08] pb-6">
        <div className="flex gap-4">
          <Image src="/sle-mark.png" alt="" width={40} height={52} className="h-[52px] w-10 shrink-0 self-start" />
          <div>
          <p className="font-display text-[26px] leading-8 font-medium text-emerald-900">{co.name}</p>
          {coAddress && <p className="mt-1 max-w-sm text-stone-600">{coAddress}</p>}
          <p className="text-stone-600">{co.contact}</p>
          {co.taxId && <p className="text-stone-600">{doc.taxIdLabel}: {co.taxId}</p>}
          </div>
        </div>
        <div className="text-right">
          <p className="font-display text-xl font-medium text-stone-900">Quotation</p>
          <span aria-hidden className="mt-1 mb-2 ml-auto block h-px w-8 bg-brass-400" />
          <p className="font-mono text-base font-medium">{doc.code}</p>
          <p className="mt-1 text-stone-600">Date: {formatDbDate(doc.issuedOn)}</p>
          {doc.validUntil && <p className="text-stone-600">Valid until: {formatDbDate(doc.validUntil)}</p>}
        </div>
      </header>

      <section className="py-5">
        <p className="text-xs font-medium text-stone-500">Quotation for</p>
        <p className="mt-1 font-medium text-stone-900">{doc.customer.businessName ?? doc.customer.name}</p>
        {doc.customer.businessName && <p>Attn: {doc.customer.name}</p>}
        {doc.customer.address && <p className="text-stone-600">{doc.customer.address}</p>}
        <p className="text-stone-600">{[doc.customer.phone, doc.customer.email].filter(Boolean).join(" · ")}</p>
        {doc.customer.gstin && <p className="text-stone-600">{doc.taxIdLabel}: {doc.customer.gstin}</p>}
      </section>

      <div className="-mx-6 overflow-x-auto sm:mx-0">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-y border-stone-900/[0.08] bg-stone-50 text-left text-xs font-medium text-stone-500">
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2 text-right">Qty</th>
              <th className="px-3 py-2 text-right">Rate</th>
              {hasDiscount && <th className="px-3 py-2 text-right">Discount</th>}
              <th className="px-3 py-2 text-right">{taxCol}</th>
              <th className="px-3 py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {doc.items.map((i, n) => {
              const img = imageSrc(i.image, { width: 240, shareToken });
              return (
              <tr key={n} className="align-top">
                <td className="px-3 py-2.5 text-stone-500">{n + 1}</td>
                <td className="px-3 py-2.5">
                  <div className="flex gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element -- Shopify CDN or private upload */}
                    {img && <img src={img} alt="" loading="lazy" className="size-16 shrink-0 rounded-md border border-stone-900/[0.06] object-cover" />}
                    <div className="whitespace-pre-line">
                      {i.description}
                      {i.sku && <span className="block text-xs text-stone-500">SKU {i.sku}</span>}
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{i.quantity}</td>
                <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">{money(i.unitPrice)}</td>
                {hasDiscount && <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">{i.discount ? `− ${money(i.discount)}` : "—"}</td>}
                <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">{i.taxRatePct}%</td>
                <td className="px-3 py-2.5 text-right font-medium tabular-nums whitespace-nowrap">{money(i.total)}</td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap justify-between gap-6 border-t border-stone-200 pt-4">
        <p className="max-w-sm text-xs text-stone-600">{amountInWords(doc.grandTotal, doc.currency)}</p>
        <dl className="w-full max-w-xs space-y-1">
          <Line label="Subtotal" value={money(doc.subtotal)} />
          {doc.discountTotal > 0 && <Line label="Discount" value={`− ${money(doc.discountTotal)}`} />}
          {taxRows(doc).map((r) => <Line key={r.label} label={r.label} value={money(r.amount)} />)}
          {doc.shipping > 0 && <Line label="Shipping" value={money(doc.shipping)} />}
          <div className="flex justify-between border-t border-stone-900/[0.12] pt-3 text-base font-medium text-stone-900">
            <dt>Total</dt>
            <dd className="tabular-nums">{money(doc.grandTotal)}</dd>
          </div>
        </dl>
      </div>

      {(doc.notes || doc.terms || co.bankDetails) && (
        <div className="mt-8 grid gap-6 border-t border-stone-200 pt-6 sm:grid-cols-2">
          {doc.notes && <Block title="Notes" text={doc.notes} className="sm:col-span-2" />}
          {doc.terms && <Block title="Terms & conditions" text={doc.terms} />}
          {co.bankDetails && <Block title="Payment details" text={co.bankDetails} />}
        </div>
      )}
    </article>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 text-stone-700">
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

function Block({ title, text, className }: { title: string; text: string; className?: string }) {
  return (
    <div className={className}>
      <p className="text-xs font-medium text-stone-500">{title}</p>
      <p className="mt-1 text-xs whitespace-pre-line text-stone-700">{text}</p>
    </div>
  );
}
