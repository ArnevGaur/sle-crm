import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { formatAddress } from "@/lib/address";
import { formatMoneyExact } from "@/lib/money";
import { dbDateToKey, todayDbDate } from "@/lib/time";
import { createOrderAction } from "@/server/actions/orders";
import { quotationForOrder } from "@/server/queries/orders";
import { OrderForm } from "@/components/forms/order-form";
import { Alert, PageHeader, Skeleton } from "@/components/ui";
import { str } from "@/components/lists/pagination";

export const metadata: Metadata = { title: "New order" };

export default function NewOrderPage({ searchParams }: PageProps<"/orders/new">) {
  return (
    <div className="max-w-3xl">
      <Suspense fallback={<Skeleton className="h-[600px]" />}>
        <NewOrder searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewOrder({ searchParams }: { searchParams: PageProps<"/orders/new">["searchParams"] }) {
  const user = await requireUser("order:edit");
  const quotationId = str((await searchParams).quotationId);
  if (!quotationId) redirect("/quotations?status=ACCEPTED");
  const q = await quotationForOrder(quotationId);
  if (!q) notFound();
  if (q.order) redirect(`/orders/${q.order.id}`);
  const value = Number(q.grandTotal);

  return (
    <>
      <PageHeader
        title="New order"
        subtitle={
          <>
            From quotation <Link href={`/quotations/${q.id}`} className="font-medium text-stone-800 hover:text-emerald-800">{q.code}</Link> for{" "}
            <span className="font-medium text-stone-800">{q.customer.name}</span> · {q._count.items} item{q._count.items === 1 ? "" : "s"} ·{" "}
            <span className="font-medium text-stone-800 tabular-nums">{formatMoneyExact(value, q.currency)}</span>
          </>
        }
      />
      {q.status !== "ACCEPTED" ? (
        <Alert>
          This quotation hasn’t been accepted yet. Open <Link href={`/quotations/${q.id}`} className="font-medium underline">{q.code}</Link> and mark it as accepted first.
        </Alert>
      ) : (
        <OrderForm
          action={createOrderAction}
          quotationId={q.id}
          quotationHref={`/quotations/${q.id}`}
          currency={q.currency}
          orderValue={value}
          canRecordPayment={can(user.role, "payment:record")}
          defaults={{ orderedOn: dbDateToKey(todayDbDate()), deliveryAddress: formatAddress(q.customer) }}
        />
      )}
    </>
  );
}
