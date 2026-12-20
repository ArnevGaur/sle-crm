import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { OPEN_STAGES, SOURCE_LABELS, STAGE_LABELS, STAGE_STYLES } from "@/lib/labels";
import { dbDateToKey, formatDate, formatDbDate, todayDbDate } from "@/lib/time";
import { formatMoney, formatMoneyExact } from "@/lib/money";
import { monthlyReceipts, ordersDashboard } from "@/server/queries/orders";
import { PaymentsChart } from "@/components/payments-chart";
import { dashboardData } from "@/server/queries/dashboard";
import { ButtonLink, Card, PageHeader, Skeleton } from "@/components/ui";
import { OrderStatusBadge, StageBadge } from "@/components/badges";

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" />
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard />
      </Suspense>
    </>
  );
}

async function Dashboard() {
  const user = await requireUser();
  const seesOrders = can(user.role, "order:view");
  const monthKey = dbDateToKey(todayDbDate()).slice(0, 7);
  if (!can(user.role, "enquiry:view")) {
    if (!seesOrders) {
      return (
        <Card title="Customer records">
          <p className="text-sm text-stone-600">Use <Link href="/customers" className="text-emerald-800 underline">Customers</Link> to look up customer records and their history.</p>
        </Card>
      );
    }
    return <AccountsDashboard monthKey={monthKey} />;
  }
  const [d, money, receipts] = await Promise.all([
    dashboardData(user.id),
    seesOrders ? ordersDashboard(monthKey) : null,
    seesOrders ? monthlyReceipts(monthKey) : null,
  ]);
  const maxStage = Math.max(1, ...OPEN_STAGES.map((s) => d.stageCounts[s]));
  const maxSource = Math.max(1, ...d.bySource.map((s) => s.count));

  const followUps = (
    <Card title="My follow-ups due" actions={<Link href="/enquiries?stage=open&assignee=me" className="text-xs font-medium text-emerald-800 hover:underline">All my enquiries</Link>}>
      {d.myDue.length === 0 ? (
        <p className="text-sm text-stone-500">Nothing due today</p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {d.myDue.map((e) => {
            const overdue = e.nextFollowUpOn! < d.today;
            return (
              <li key={e.id} className="relative -mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-stone-50">
                <div className="min-w-0">
                  <Link href={`/enquiries/${e.id}`} className="block truncate text-sm font-medium text-stone-900 after:absolute after:inset-0 hover:text-emerald-800">{e.productInterest}</Link>
                  <p className="text-xs text-stone-500">{e.customer.name} · {e.code}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StageBadge stage={e.stage} />
                  <span className={`text-xs font-medium ${overdue ? "text-red-700" : "text-stone-600"}`}>
                    {overdue ? `Overdue · ${formatDbDate(e.nextFollowUpOn)}` : "Today"}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );

  const pipeline = (
    <Card title="Open pipeline" actions={<Link href="/enquiries/pipeline" className="text-xs font-medium text-emerald-800 hover:underline">Board</Link>}>
      <ul className="space-y-3">
        {OPEN_STAGES.map((s, i) => (
          <li key={s}>
            <Link href={`/enquiries?stage=${s}`} className="group block">
              <div className="flex justify-between text-xs">
                <span className="text-stone-600 transition-colors group-hover:text-emerald-800">{STAGE_LABELS[s]}</span>
                <span className="font-medium tabular-nums text-stone-900">{d.stageCounts[s]}</span>
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-stone-100">
                <div className={`h-2 origin-left animate-grow-x rounded-full ${STAGE_STYLES[s]}`} style={{ width: `${(d.stageCounts[s] / maxStage) * 100}%`, ["--delay" as string]: `${120 + i * 50}ms` }} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {can(user.role, "quotation:view") && (
        <Link href="/quotations?status=open" className="group mt-5 block border-t border-stone-900/[0.06] pt-4">
          <p className="text-xs text-stone-500">Quoted, awaiting the customer’s reply</p>
          <p className="mt-1 text-lg text-stone-900 tabular-nums transition-colors group-hover:text-emerald-800">
            {d.awaitingReply.length === 0 ? formatMoney(0) : d.awaitingReply.map((q) => formatMoney(q.amount, q.currency)).join(" · ")}
          </p>
          {d.awaitingReply.length > 0 && (
            <p className="text-xs text-stone-500">
              {d.awaitingReply.reduce((n, q) => n + q.count, 0)} quotation{d.awaitingReply.reduce((n, q) => n + q.count, 0) === 1 ? "" : "s"}
            </p>
          )}
        </Link>
      )}
    </Card>
  );

  const recent = (
    <Card title="Recent enquiries" actions={<ButtonLink href="/enquiries/new" size="sm">Add lead</ButtonLink>}>
      <ul className="divide-y divide-stone-100">
        {d.recent.map((e) => (
          <li key={e.id} className="relative -mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-stone-50">
            <div className="min-w-0">
              <Link href={`/enquiries/${e.id}`} className="block truncate text-sm font-medium text-stone-900 after:absolute after:inset-0 hover:text-emerald-800">{e.productInterest}</Link>
              <p className="text-xs text-stone-500">{e.customer.name} · {formatDate(e.receivedAt)} · {e.assignedTo?.name ?? "Unassigned"}</p>
            </div>
            <StageBadge stage={e.stage} />
          </li>
        ))}
      </ul>
    </Card>
  );

  const sources = (
    <Card title="Enquiries by source (90 days)">
      {d.bySource.length === 0 ? (
        <p className="text-sm text-stone-500">No enquiries yet</p>
      ) : (
        <ul className="space-y-2.5">
          {d.bySource.map((s, i) => (
            <li key={s.source}>
              <div className="flex justify-between text-xs">
                <span className="text-stone-700">{SOURCE_LABELS[s.source]}</span>
                <span className="font-medium tabular-nums text-stone-900">{s.count}</span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-stone-100">
                <div className="h-1.5 origin-left animate-grow-x rounded-full bg-stone-400" style={{ width: `${(s.count / maxSource) * 100}%`, ["--delay" as string]: `${160 + i * 50}ms` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 border-t border-stone-100 pt-3 text-xs text-stone-500">{d.customers} customers on file</p>
    </Card>
  );

  return (
    <div className="stagger space-y-6">
      <div className={`stagger grid grid-cols-2 gap-4 ${money ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        <Kpi label="Open enquiries" value={d.openCount} href="/enquiries?stage=open" />
        <Kpi label="New in last 7 days" value={d.newThisWeek} href="/enquiries" />
        <Kpi label="Overdue follow-ups" value={d.overdue} href="/enquiries?followUp=overdue" alert={d.overdue > 0} />
        <Kpi
          label="Conversion rate (90 days)"
          value={d.conversionRate === null ? "—" : `${Math.round(d.conversionRate * 100)}%`}
          hint={`${d.converted} converted · ${d.lost} lost`}
        />
        {money && <DueKpi due={money.due} />}
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <div className="stagger space-y-6 lg:col-span-2">
          {receipts && <ReceiptsCard receipts={receipts} />}
          {followUps}
          {recent}
        </div>
        <div className="stagger space-y-6">
          {pipeline}
          {sources}
        </div>
      </div>
    </div>
  );
}

function ReceiptsCard({ receipts }: { receipts: Awaited<ReturnType<typeof monthlyReceipts>> }) {
  const other = receipts.otherCurrencies.filter((c) => c.total !== 0);
  return (
    <Card title="Payments received" className="lg:col-span-2" actions={<Link href="/payments" className="text-xs font-medium text-emerald-800 hover:underline">All payments</Link>}>
      <PaymentsChart
        data={receipts.inr}
        note={other.length ? `INR only. Also received over these 6 months: ${other.map((o) => formatMoney(o.total, o.currency)).join(", ")}` : undefined}
      />
    </Card>
  );
}

function DueKpi({ due }: { due: Awaited<ReturnType<typeof ordersDashboard>>["due"] }) {
  const [first, ...rest] = due;
  return (
    <Kpi
      label="Balance due on orders"
      value={first ? formatMoney(first.amount, first.currency) : formatMoney(0)}
      hint={[...rest.map((r) => formatMoney(r.amount, r.currency)), `${due.reduce((n, r) => n + r.orders, 0)} order${due.reduce((n, r) => n + r.orders, 0) === 1 ? "" : "s"}`].join(" · ")}
      href="/orders?status=all&payment=due"
    />
  );
}

async function AccountsDashboard({ monthKey }: { monthKey: string }) {
  const [m, receipts] = await Promise.all([ordersDashboard(monthKey), monthlyReceipts(monthKey)]);
  const month = new Intl.DateTimeFormat("en-IN", { month: "long", timeZone: "UTC" }).format(new Date(`${monthKey}-01T00:00:00Z`));
  const received = m.receivedThisMonth.length ? m.receivedThisMonth : [{ currency: "INR", amount: 0 }];
  return (
    <div className="stagger space-y-6">
      <div className="stagger grid grid-cols-2 gap-4 lg:grid-cols-4">
        <DueKpi due={m.due} />
        {received.map((r) => (
          <Kpi key={r.currency} label={`Received in ${month}${received.length > 1 ? ` (${r.currency})` : ""}`} value={formatMoney(r.amount, r.currency)} href={`/payments?month=${monthKey}`} />
        ))}
      </div>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
      <ReceiptsCard receipts={receipts} />
      <Card title="Oldest balances due" actions={<Link href="/orders?status=all&payment=due" className="text-xs font-medium text-emerald-800 hover:underline">All orders with a balance</Link>}>
        {m.dueOrders.length === 0 ? (
          <p className="text-sm text-stone-500">Every order is paid up</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {m.dueOrders.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <Link href={`/orders/${o.id}`} className="block truncate text-sm font-medium text-stone-900 hover:text-emerald-800">{o.customer.name}</Link>
                  <p className="text-xs text-stone-500">{o.code} · ordered {formatDbDate(o.orderedOn)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <OrderStatusBadge status={o.status} />
                  <span className="text-sm tabular-nums text-stone-900">{formatMoneyExact(Number(o.orderValue) - Number(o.amountPaid), o.currency)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      </div>
    </div>
  );
}

function Kpi({ label, value, href, hint, alert }: { label: string; value: React.ReactNode; href?: string; hint?: string; alert?: boolean }) {
  const body = (
    <div className="h-full animate-rise rounded-2xl border border-stone-900/[0.08] bg-white px-5 py-4 transition-colors hover:border-stone-900/[0.16]">
      <p className="text-sm text-stone-500">{label}</p>
      <p className={`mt-2 text-[28px] leading-8 tabular-nums ${alert ? "text-red-700" : "text-stone-900"}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function DashboardSkeleton() {
  return (
    <div className="stagger space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div>
      <div className="grid grid-cols-3 gap-6"><Skeleton className="col-span-2 h-72" /><Skeleton className="h-72" /></div>
    </div>
  );
}
