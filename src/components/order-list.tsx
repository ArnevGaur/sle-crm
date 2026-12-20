import Link from "next/link";
import type { OrderStatus, PaymentStatus } from "@/generated/prisma/enums";
import { formatMoneyExact } from "@/lib/money";
import { formatDbDate } from "@/lib/time";
import { OrderStatusBadge } from "@/components/badges";

type Row = { id: string; code: string; status: OrderStatus; paymentStatus: PaymentStatus; orderedOn: Date; currency: string; orderValue: { toString(): string }; amountPaid: { toString(): string } };

/** Compact order rows for customer and enquiry pages: value, status and what is still owed. */
export function OrderList({ orders }: { orders: Row[] }) {
  return (
    <ul className="divide-y divide-stone-100">
      {orders.map((o) => {
        const balance = o.status === "CANCELLED" ? 0 : Math.max(0, Number(o.orderValue) - Number(o.amountPaid));
        return (
          <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
            <div>
              <Link href={`/orders/${o.id}`} className="font-mono text-xs font-medium text-stone-900 hover:text-emerald-800">{o.code}</Link>
              <p className="text-xs text-stone-500">
                {formatDbDate(o.orderedOn)}
                {balance > 0 ? ` · ${formatMoneyExact(balance, o.currency)} due` : o.paymentStatus === "PAID" ? " · paid" : ""}
              </p>
            </div>
            <span className="flex items-center gap-2">
              <span className="text-sm tabular-nums">{formatMoneyExact(o.orderValue, o.currency)}</span>
              <OrderStatusBadge status={o.status} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
