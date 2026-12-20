// Payment arithmetic for orders, shared by the server (authoritative) and the
// browser (live balance in the payment form). Works in whole paise/fils.
import type { PaymentStatus, PaymentType } from "@/generated/prisma/enums";

type Amount = number | string | { toString(): string };

const minor = (v: Amount) => Math.round(Number(v.toString()) * 100);
const major = (m: number) => m / 100;

export type PaymentSummary = {
  received: number; // all non-refund payments
  refunded: number;
  net: number; // received − refunded
  balance: number; // still owed, never negative
  status: PaymentStatus;
  /** 0–1, how much of the order value has been paid. */
  progress: number;
};

export function summarisePayments(orderValue: Amount, payments: { type: PaymentType; amount: Amount }[]): PaymentSummary {
  const value = minor(orderValue);
  let received = 0;
  let refunded = 0;
  for (const p of payments) {
    if (p.type === "REFUND") refunded += minor(p.amount);
    else received += minor(p.amount);
  }
  const net = received - refunded;
  const status: PaymentStatus =
    net <= 0 ? (refunded > 0 ? "REFUNDED" : "UNPAID") : net >= value ? "PAID" : "PARTIALLY_PAID";
  return {
    received: major(received),
    refunded: major(refunded),
    net: major(net),
    balance: major(Math.max(0, value - net)),
    status,
    progress: value > 0 ? Math.min(1, Math.max(0, net / value)) : 0,
  };
}
