"use client";

import { useActionState, useState, useTransition } from "react";
import type { OrderStatus, PaymentType } from "@/generated/prisma/enums";
import { ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS, PAYMENT_TYPE_LABELS, options } from "@/lib/labels";
import { formatMoneyExact } from "@/lib/money";
import type { FormState } from "@/lib/validation";
import {
  cancelOrderAction,
  deletePaymentAction,
  recordPaymentAction,
  restoreOrderAction,
  setOrderStatusAction,
  updateOrderDetailsAction,
} from "@/server/actions/orders";
import { Alert, Button, Field, Spinner, inputClass } from "@/components/ui";
import { toast, useActionToast } from "@/components/toast";

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  CONFIRMED: { to: "PROCESSING", label: "Start production" },
  PAYMENT_PENDING: { to: "PROCESSING", label: "Start production" },
  PROCESSING: { to: "DISPATCHED", label: "Mark dispatched" },
  DISPATCHED: { to: "DELIVERED", label: "Mark delivered" },
  DELIVERED: { to: "COMPLETED", label: "Mark completed" },
};

export function StatusControls(p: { orderId: string; code: string; status: OrderStatus; paid: boolean; canEdit: boolean; canCancel: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const run = (key: string, fn: () => Promise<{ error?: string }>, done: string) =>
    start(async () => {
      setError(null);
      setBusy(key);
      const r = await fn();
      setBusy(null);
      if (r.error) setError(r.error);
      else {
        setCancelling(false);
        toast(done);
      }
    });

  if (p.status === "CANCELLED") {
    return p.canCancel ? (
      <div className="space-y-3">
        {error && <Alert>{error}</Alert>}
        <Button variant="secondary" disabled={pending} loading={busy === "restore"} onClick={() => run("restore", () => restoreOrderAction(p.orderId), `${p.code} restored`)}>Restore order</Button>
      </div>
    ) : (
      <p className="text-sm text-stone-500">This order is cancelled.</p>
    );
  }

  const next = NEXT[p.status];
  const blocked = next?.to === "COMPLETED" && !p.paid;
  const others = options(ORDER_STATUS_LABELS).filter((o) => o.value !== p.status && o.value !== "CANCELLED" && (o.value !== "COMPLETED" || p.paid));

  return (
    <div className="space-y-4">
      {error && <Alert>{error}</Alert>}
      {p.canEdit && (
        <>
          {next && !blocked && (
            <Button disabled={pending} loading={busy === "next"} onClick={() => run("next", () => setOrderStatusAction(p.orderId, next.to), `Moved to ${ORDER_STATUS_LABELS[next.to]}`)} className="w-full">{next.label}</Button>
          )}
          {blocked && <p className="text-sm text-stone-600">Delivered. The order completes once the balance is paid.</p>}
          {p.status === "COMPLETED" && <p className="text-sm text-stone-600">Delivered and fully paid.</p>}
          <div className="flex gap-2">
            <label htmlFor="move-to" className="sr-only">Move to</label>
            <select
              id="move-to"
              value=""
              disabled={pending}
              onChange={(e) => {
                const to = e.target.value as OrderStatus;
                if (to) run("move", () => setOrderStatusAction(p.orderId, to), `Moved to ${ORDER_STATUS_LABELS[to]}`);
              }}
              className={inputClass}
            >
              <option value="">Move to another status</option>
              {others.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        </>
      )}
      {p.canCancel && p.status !== "COMPLETED" && (
        cancelling ? (
          <form
            className="animate-pop space-y-2 rounded-lg border border-stone-900/[0.08] bg-stone-50 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              run("cancel", () => cancelOrderAction(p.orderId, reason), `${p.code} cancelled`);
            }}
          >
            <label htmlFor="cancel-reason" className="block text-sm text-stone-700">Why is {p.code} being cancelled?</label>
            <textarea id="cancel-reason" rows={2} required value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} autoFocus />
            <div className="flex gap-2">
              <Button type="submit" variant="danger" loading={busy === "cancel"}>Cancel order</Button>
              <Button type="button" variant="ghost" onClick={() => setCancelling(false)}>Keep order</Button>
            </div>
          </form>
        ) : (
          <Button variant="ghost" size="sm" className="-ml-2.5 text-red-700 hover:bg-red-50" onClick={() => setCancelling(true)}>Cancel order</Button>
        )
      )}
    </div>
  );
}

type DeliveryDefaults = Record<"expectedDeliveryOn" | "dispatchedOn" | "deliveredOn" | "courier" | "trackingNumber" | "deliveryAddress" | "notes", string>;

export function DeliveryForm({ orderId, defaults }: { orderId: string; defaults: DeliveryDefaults }) {
  const [state, action, pending] = useActionState((prev: FormState, fd: FormData) => updateOrderDetailsAction(orderId, prev, fd), {});
  useActionToast(state, "Delivery details saved");
  const v = (k: keyof DeliveryDefaults) => state.values?.[k] ?? defaults[k];
  const err = (k: string) => state.fieldErrors?.[k];
  return (
    <form action={action} className="space-y-4">
      {state.error && <Alert>{state.error}</Alert>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Expected" name="expectedDeliveryOn" error={err("expectedDeliveryOn")} className="col-span-2">
          <input id="expectedDeliveryOn" name="expectedDeliveryOn" type="date" defaultValue={v("expectedDeliveryOn")} className={inputClass} />
        </Field>
        <Field label="Dispatched" name="dispatchedOn" error={err("dispatchedOn")}>
          <input id="dispatchedOn" name="dispatchedOn" type="date" defaultValue={v("dispatchedOn")} className={inputClass} />
        </Field>
        <Field label="Delivered" name="deliveredOn" error={err("deliveredOn")}>
          <input id="deliveredOn" name="deliveredOn" type="date" defaultValue={v("deliveredOn")} className={inputClass} />
        </Field>
        <Field label="Courier" name="courier" error={err("courier")}>
          <input id="courier" name="courier" defaultValue={v("courier")} className={inputClass} />
        </Field>
        <Field label="Tracking no." name="trackingNumber" error={err("trackingNumber")}>
          <input id="trackingNumber" name="trackingNumber" defaultValue={v("trackingNumber")} className={inputClass} />
        </Field>
        <Field label="Delivery address" name="deliveryAddress" error={err("deliveryAddress")} className="col-span-2">
          <textarea id="deliveryAddress" name="deliveryAddress" rows={3} defaultValue={v("deliveryAddress")} className={inputClass} />
        </Field>
        <Field label="Notes" name="notes" error={err("notes")} className="col-span-2">
          <textarea id="notes" name="notes" rows={2} defaultValue={v("notes")} className={inputClass} />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="secondary" loading={pending}>Save delivery details</Button>
      </div>
    </form>
  );
}

type PaymentState = FormState & { n: number };
type PaymentProps = { orderId: string; currency: string; balance: number; received: number; firstPayment: boolean; refundOnly: boolean; today: string };

/** Folded behind a button so the order reads payments-first; opens in place and folds again after saving. */
export function PaymentForm(p: PaymentProps) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(async (prev: PaymentState, fd: FormData): Promise<PaymentState> => {
    const r = await recordPaymentAction(p.orderId, prev, fd);
    if (r.ok) setOpen(false);
    return { ...r, n: prev.n + (r.ok ? 1 : 0) };
  }, { n: 0 });
  useActionToast(state, "Payment recorded");
  const title = p.refundOnly ? "Record a refund" : "Record a payment";

  if (!open) {
    return (
      <Button variant={p.refundOnly ? "secondary" : "primary"} onClick={() => setOpen(true)}>
        {title}
      </Button>
    );
  }
  return (
    <form action={action} className="animate-pop space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-stone-900">{title}</h3>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>Close</Button>
      </div>
      {state.error && <Alert>{state.error}</Alert>}
      {/* Remounted after each successful save so the fields start empty again. */}
      <PaymentFields key={state.n} {...p} state={state} pending={pending} />
    </form>
  );
}

function PaymentFields(p: PaymentProps & { state: PaymentState; pending: boolean }) {
  const { state } = p;
  const v = (k: string, d = "") => (state.error ? (state.values?.[k] ?? d) : d);
  const err = (k: string) => (state.error ? state.fieldErrors?.[k] : undefined);
  const defaultType: PaymentType = p.refundOnly ? "REFUND" : p.firstPayment ? "ADVANCE" : "PARTIAL";
  const [type, setType] = useState<PaymentType>((v("type") as PaymentType) || defaultType);
  const [amount, setAmount] = useState(v("amount"));
  const money = (n: number) => formatMoneyExact(n, p.currency);
  const types = options(PAYMENT_TYPE_LABELS).filter((o) => (p.refundOnly ? o.value === "REFUND" : o.value !== "REFUND" || p.received > 0));
  const amt = Number(amount.replace(/[,\s]/g, "")) || 0;
  const after = Math.max(0, p.balance - amt);

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Type" name="type" error={err("type")}>
          <select id="type" name="type" value={type} onChange={(e) => setType(e.target.value as PaymentType)} className={inputClass}>
            {types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
        <Field
          label={`Amount (${p.currency})`}
          name="amount"
          error={err("amount")}
          hint={
            amt > 0 ? (
              type === "REFUND" ? `${money(Math.max(0, p.received - amt))} kept after refund` : after > 0 ? `${money(after)} will remain due` : "Clears the balance"
            ) : type === "REFUND" ? (
              `Up to ${money(p.received)}`
            ) : (
              <button
                type="button"
                className="text-emerald-800 hover:underline"
                onClick={() => {
                  setAmount(String(p.balance));
                  setType(p.firstPayment ? "ADVANCE" : "FINAL");
                }}
              >
                Fill full balance {money(p.balance)}
              </button>
            )
          }
        >
          <input id="amount" name="amount" inputMode="decimal" required autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Paid by" name="method" error={err("method")}>
          <select id="method" name="method" defaultValue={v("method", "BANK_TRANSFER")} className={inputClass}>
            {options(PAYMENT_METHOD_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
        <Field label="Date" name="paidOn" error={err("paidOn")}>
          <input id="paidOn" name="paidOn" type="date" required defaultValue={v("paidOn", p.today)} className={inputClass} />
        </Field>
        <Field label="Reference" name="reference" error={err("reference")} hint="UTR, UPI or cheque no.">
          <input id="reference" name="reference" defaultValue={v("reference")} className={inputClass} />
        </Field>
        <Field label="Note" name="notes" error={err("notes")}>
          <input id="notes" name="notes" defaultValue={v("notes")} className={inputClass} />
        </Field>
      </div>
      <Button type="submit" loading={p.pending}>{p.pending ? "Saving…" : type === "REFUND" ? "Record refund" : "Record payment"}</Button>
    </>
  );
}

export function DeleteButton({ paymentId, label }: { paymentId: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        confirm(`Remove this payment? ${label}`) &&
        start(async () => {
          const r = await deletePaymentAction(paymentId);
          toast(r.error ?? "Payment removed", r.error ? "error" : "success");
        })
      }
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-stone-500 transition-colors hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
    >
      {pending && <Spinner className="size-3" />}
      Remove
    </button>
  );
}
