import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { ORDER_FLOW, ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS, PAYMENT_TYPE_LABELS } from "@/lib/labels";
import { formatDate, formatDateTime, formatDbDate, dbDateToKey, todayDbDate } from "@/lib/time";
import { formatMoneyExact } from "@/lib/money";
import { summarisePayments } from "@/lib/order-math";
import { getOrder } from "@/server/queries/orders";
import { Alert, ButtonLink, Card, DescriptionList, PageHeader, Skeleton, cx } from "@/components/ui";
import { OrderStatusBadge, PaymentStatusBadge, StageBadge } from "@/components/badges";
import { AnimatedMoney } from "@/components/animated-number";
import { DeleteButton, DeliveryForm, PaymentForm, StatusControls } from "./controls";

export default function OrderPage({ params }: PageProps<"/orders/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[900px]" />}>
      <OrderDetail params={params} />
    </Suspense>
  );
}

async function OrderDetail({ params }: { params: PageProps<"/orders/[id]">["params"] }) {
  const user = await requireUser("order:view");
  const o = await getOrder((await params).id);
  if (!o) notFound();
  const money = (v: number | { toString(): string }) => formatMoneyExact(v, o.currency);
  const pay = summarisePayments(o.orderValue, o.payments);
  const cancelled = o.status === "CANCELLED";
  const canEdit = can(user.role, "order:edit");
  const canPay = can(user.role, "payment:record");
  const itemsTotal = o.items.reduce((s, i) => s + Math.round(Number(i.lineTotal) * 100), 0) / 100;
  const hasDiscount = o.items.some((i) => Number(i.discountAmount) > 0);
  const taxLabel = o.currency === "AED" ? "VAT" : "GST";

  return (
    <>
      <PageHeader
        title={`Order ${o.code}`}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <OrderStatusBadge status={o.status} />
            <PaymentStatusBadge status={o.paymentStatus} />
            <span>for <Link href={`/customers/${o.customer.id}`} className="font-medium text-stone-800 hover:text-emerald-800">{o.customer.name}</Link></span>
            <span>·</span>
            <span className="font-medium text-stone-800 tabular-nums">{money(o.orderValue)}</span>
          </span>
        }
        actions={o.quotation && <ButtonLink href={`/api/quotations/${o.quotation.id}/pdf`} target="_blank" variant="secondary" prefetch={false}>Quotation PDF</ButtonLink>}
      />

      {cancelled && (
        <div className="mb-6">
          <Alert>
            Cancelled {o.cancelledAt ? formatDate(o.cancelledAt) : ""}{o.cancelReason ? `: ${o.cancelReason}` : ""}.
            {pay.net > 0 && ` ${money(pay.net)} was received; record a refund below if it is being returned.`}
          </Alert>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="stagger space-y-6 xl:col-span-2">
          {!cancelled && <OrderProgress status={o.status} dates={{ CONFIRMED: o.orderedOn, DISPATCHED: o.dispatchedOn, DELIVERED: o.deliveredOn }} />}

          <Card title="Payments">
            <div className="grid grid-cols-3 gap-4">
              <Figure label="Order value" value={Number(o.orderValue)} currency={o.currency} />
              <Figure label={pay.refunded > 0 ? "Received, net of refunds" : "Received"} value={pay.net} currency={o.currency} />
              <Figure label="Balance due" value={cancelled ? 0 : pay.balance} currency={o.currency} strong={!cancelled && pay.balance > 0} />
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-label="Paid" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pay.progress * 100)}>
              <div className="h-2 w-full origin-left animate-grow-x rounded-full bg-emerald-700 transition-transform duration-700" style={{ transform: `scaleX(${pay.progress})`, ["--delay" as string]: "150ms" }} />
            </div>
            <p className="mt-2 text-xs text-stone-500">
              {Math.round(pay.progress * 100)}% paid{pay.refunded > 0 ? ` · ${money(pay.refunded)} refunded` : ""}
            </p>

            {o.payments.length > 0 && (
              <div className="-mx-5 mt-5 overflow-x-auto border-t border-stone-900/[0.06]">
                <table className="min-w-full text-sm">
                  <thead className="text-left text-xs text-stone-500">
                    <tr>
                      <th className="px-5 py-2.5 font-normal">Date</th>
                      <th className="px-3 py-2.5 font-normal">Type</th>
                      <th className="px-3 py-2.5 font-normal">Method</th>
                      <th className="px-3 py-2.5 font-normal">Reference</th>
                      <th className="px-3 py-2.5 text-right font-normal">Amount</th>
                      {canPay && <th className="px-5 py-2.5"><span className="sr-only">Remove</span></th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {o.payments.map((p) => (
                      <tr key={p.id} className="align-top">
                        <td className="px-5 py-2.5 whitespace-nowrap">{formatDbDate(p.paidOn)}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{PAYMENT_TYPE_LABELS[p.type]}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{PAYMENT_METHOD_LABELS[p.method]}</td>
                        <td className="px-3 py-2.5">
                          <span className="font-mono text-xs">{p.reference ?? "—"}</span>
                          {p.notes && <span className="block text-xs text-stone-500">{p.notes}</span>}
                          <span className="block text-xs text-stone-400">Recorded by {p.recordedBy?.name ?? "—"}, {formatDateTime(p.createdAt)}</span>
                        </td>
                        <td className={cx("px-3 py-2.5 text-right whitespace-nowrap tabular-nums", p.type === "REFUND" ? "text-red-700" : "text-stone-900")}>
                          {p.type === "REFUND" ? `− ${money(p.amount)}` : money(p.amount)}
                        </td>
                        {canPay && (
                          <td className="px-5 py-2 text-right">
                            <DeleteButton paymentId={p.id} label={`${PAYMENT_TYPE_LABELS[p.type]} of ${money(p.amount)} on ${formatDbDate(p.paidOn)}`} />
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {canPay && (cancelled ? pay.net > 0 : true) && (pay.balance > 0 || pay.net > 0) && (
              <div className="mt-5 border-t border-stone-900/[0.06] pt-5">
                <PaymentForm
                  orderId={o.id}
                  currency={o.currency}
                  balance={cancelled ? 0 : pay.balance}
                  received={pay.net}
                  firstPayment={o.payments.length === 0}
                  refundOnly={cancelled}
                  today={dbDateToKey(todayDbDate())}
                />
              </div>
            )}
            {!canPay && pay.balance > 0 && !cancelled && <p className="mt-4 text-xs text-stone-500">Accounts or Management record payments on this order.</p>}
          </Card>

          <Card title={`Items (${o.items.length})`}>
            <div className="-mx-5 -my-5 overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-stone-50 text-left text-xs text-stone-500">
                  <tr>
                    <th className="px-5 py-2.5 font-normal">Description</th>
                    <th className="px-3 py-2.5 text-right font-normal">Qty</th>
                    <th className="px-3 py-2.5 text-right font-normal">Rate</th>
                    {hasDiscount && <th className="px-3 py-2.5 text-right font-normal">Discount</th>}
                    <th className="px-3 py-2.5 text-right font-normal">{taxLabel}</th>
                    <th className="px-5 py-2.5 text-right font-normal">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {o.items.map((i) => (
                    <tr key={i.id} className="align-top">
                      <td className="px-5 py-2.5 whitespace-pre-line">
                        {i.description}
                        {i.product?.sku && <span className="block text-xs text-stone-500">SKU {i.product.sku}</span>}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{i.quantity}</td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">{money(i.unitPrice)}</td>
                      {hasDiscount && <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">{Number(i.discountAmount) > 0 ? `− ${money(i.discountAmount)}` : "—"}</td>}
                      <td className="px-3 py-2.5 text-right tabular-nums">{Number(i.taxRatePct)}%</td>
                      <td className="px-5 py-2.5 text-right whitespace-nowrap tabular-nums">{money(i.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-stone-900/[0.08] text-sm">
                  {Number(o.shipping) > 0 && (
                    <>
                      <tr>
                        <td colSpan={hasDiscount ? 5 : 4} className="px-5 pt-3 text-right text-stone-600">Items incl. {taxLabel}</td>
                        <td className="px-5 pt-3 text-right tabular-nums">{money(itemsTotal)}</td>
                      </tr>
                      <tr>
                        <td colSpan={hasDiscount ? 5 : 4} className="px-5 pt-1 text-right text-stone-600">Shipping</td>
                        <td className="px-5 pt-1 text-right tabular-nums">{money(o.shipping)}</td>
                      </tr>
                    </>
                  )}
                  <tr>
                    <td colSpan={hasDiscount ? 5 : 4} className="px-5 pt-2 pb-4 text-right font-medium text-stone-900">Order value</td>
                    <td className="px-5 pt-2 pb-4 text-right font-medium whitespace-nowrap text-stone-900 tabular-nums">{money(o.orderValue)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>
        </div>

        <div className="stagger space-y-6">
          {(canEdit || can(user.role, "order:cancel")) && (
            <Card title="Status">
              <StatusControls
                orderId={o.id}
                code={o.code}
                status={o.status}
                paid={o.paymentStatus === "PAID"}
                canEdit={canEdit}
                canCancel={can(user.role, "order:cancel")}
              />
            </Card>
          )}

          <Card title="Delivery">
            {canEdit && !cancelled ? (
              <DeliveryForm
                orderId={o.id}
                defaults={{
                  expectedDeliveryOn: o.expectedDeliveryOn ? dbDateToKey(o.expectedDeliveryOn) : "",
                  dispatchedOn: o.dispatchedOn ? dbDateToKey(o.dispatchedOn) : "",
                  deliveredOn: o.deliveredOn ? dbDateToKey(o.deliveredOn) : "",
                  courier: o.courier ?? "",
                  trackingNumber: o.trackingNumber ?? "",
                  deliveryAddress: o.deliveryAddress ?? "",
                  notes: o.notes ?? "",
                }}
              />
            ) : (
              <DescriptionList
                items={[
                  { label: "Expected", value: o.expectedDeliveryOn && formatDbDate(o.expectedDeliveryOn) },
                  { label: "Dispatched", value: o.dispatchedOn && formatDbDate(o.dispatchedOn) },
                  { label: "Courier", value: o.courier },
                  { label: "Tracking", value: o.trackingNumber },
                  { label: "Delivered", value: o.deliveredOn && formatDbDate(o.deliveredOn) },
                  { label: "Address", value: o.deliveryAddress },
                  { label: "Notes", value: o.notes },
                ]}
              />
            )}
          </Card>

          <Card title="Details">
            <DescriptionList
              items={[
                { label: "Customer", value: <Link href={`/customers/${o.customer.id}`} className="hover:text-emerald-800">{o.customer.name}</Link> },
                { label: "Phone", value: o.customer.phone },
                { label: "Quotation", value: o.quotation && <Link href={`/quotations/${o.quotation.id}`} className="hover:text-emerald-800">{o.quotation.code}</Link> },
                { label: "Enquiry", value: o.enquiry && <span className="flex flex-wrap items-center gap-1.5"><Link href={`/enquiries/${o.enquiry.id}`} className="hover:text-emerald-800">{o.enquiry.code}</Link><StageBadge stage={o.enquiry.stage} /></span> },
                { label: "Ordered", value: formatDbDate(o.orderedOn) },
                { label: "Created by", value: o.createdBy?.name },
              ]}
            />
          </Card>
        </div>
      </div>
    </>
  );
}

function Figure({ label, value, currency, strong }: { label: string; value: number; currency: string; strong?: boolean }) {
  return (
    <div>
      <p className="text-xs text-stone-500">{label}</p>
      <AnimatedMoney value={value} currency={currency} className={cx("mt-1 block text-xl tabular-nums", strong ? "text-stone-900" : "text-stone-700")} />
    </div>
  );
}

function OrderProgress({ status, dates }: { status: (typeof ORDER_FLOW)[number] | "PAYMENT_PENDING" | "CANCELLED"; dates: Partial<Record<string, Date | null>> }) {
  const idx = status === "PAYMENT_PENDING" ? 0 : ORDER_FLOW.indexOf(status as (typeof ORDER_FLOW)[number]);
  return (
    <section className="rounded-2xl border border-stone-900/[0.08] bg-white px-5 py-4">
      <ol className="flex gap-1" aria-label="Order progress">
        {ORDER_FLOW.map((s, i) => {
          const reached = i <= idx;
          const current = i === idx;
          const date = dates[s];
          return (
            <li key={s} className="min-w-0 flex-1" aria-current={current ? "step" : undefined}>
              <div className="h-1.5 overflow-hidden rounded-full bg-stone-200">
                {reached && <div className="h-1.5 origin-left animate-grow-x rounded-full bg-emerald-700" style={{ ["--delay" as string]: `${i * 90}ms` }} />}
              </div>
              <p className={cx("mt-2 truncate text-xs", current ? "font-medium text-stone-900" : "text-stone-500")}>
                {current && status === "PAYMENT_PENDING" ? ORDER_STATUS_LABELS.PAYMENT_PENDING : ORDER_STATUS_LABELS[s]}
              </p>
              {date && reached && <p className="truncate text-xs text-stone-400 tabular-nums">{formatDbDate(date)}</p>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
