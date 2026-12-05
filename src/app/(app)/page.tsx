import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { OPEN_STAGES, SOURCE_LABELS, STAGE_LABELS } from "@/lib/labels";
import { formatDate, formatDbDate } from "@/lib/time";
import { dashboardData } from "@/server/queries/dashboard";
import { ButtonLink, Card, PageHeader, Skeleton } from "@/components/ui";
import { StageBadge } from "@/components/badges";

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
  if (!can(user.role, "enquiry:view")) {
    return (
      <Card title={`Welcome, ${user.name}`}>
        <p className="text-sm text-stone-600">Use <Link href="/customers" className="text-emerald-800 underline">Customers</Link> to look up customer records and their history.</p>
      </Card>
    );
  }
  const d = await dashboardData(user.id);
  const maxStage = Math.max(1, ...OPEN_STAGES.map((s) => d.stageCounts[s]));
  const maxSource = Math.max(1, ...d.bySource.map((s) => s.count));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Open enquiries" value={d.openCount} href="/enquiries?stage=open" />
        <Kpi label="New in last 7 days" value={d.newThisWeek} href="/enquiries" />
        <Kpi label="Overdue follow-ups" value={d.overdue} href="/enquiries?followUp=overdue" alert={d.overdue > 0} />
        <Kpi
          label="Conversion rate (90 days)"
          value={d.conversionRate === null ? "—" : `${Math.round(d.conversionRate * 100)}%`}
          hint={`${d.converted} converted · ${d.lost} lost`}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card title="My follow-ups due" className="lg:col-span-2" actions={<Link href="/enquiries?stage=open&assignee=me" className="text-xs font-medium text-emerald-800 hover:underline">All my enquiries</Link>}>
          {d.myDue.length === 0 ? (
            <p className="text-sm text-stone-500">Nothing due today. 🎉</p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {d.myDue.map((e) => {
                const overdue = e.nextFollowUpOn! < d.today;
                return (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <Link href={`/enquiries/${e.id}`} className="block truncate text-sm font-medium text-stone-900 hover:text-emerald-800">{e.productInterest}</Link>
                      <p className="text-xs text-stone-500">{e.customer.name} · {e.code}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StageBadge stage={e.stage} />
                      <span className={`text-xs font-medium ${overdue ? "text-red-600" : "text-amber-700"}`}>
                        {overdue ? `Overdue · ${formatDbDate(e.nextFollowUpOn)}` : "Today"}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title="Open pipeline" actions={<Link href="/enquiries/pipeline" className="text-xs font-medium text-emerald-800 hover:underline">Board</Link>}>
          <ul className="space-y-2.5">
            {OPEN_STAGES.map((s) => (
              <li key={s}>
                <Link href={`/enquiries?stage=${s}`} className="group block">
                  <div className="flex justify-between text-xs">
                    <span className="text-stone-700 group-hover:text-emerald-800">{STAGE_LABELS[s]}</span>
                    <span className="font-medium tabular-nums text-stone-900">{d.stageCounts[s]}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-stone-100">
                    <div className="h-1.5 rounded-full bg-emerald-700" style={{ width: `${(d.stageCounts[s] / maxStage) * 100}%` }} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card title="Recent enquiries" className="lg:col-span-2" actions={<ButtonLink href="/enquiries/new" className="px-2.5 py-1 text-xs">New enquiry</ButtonLink>}>
          <ul className="divide-y divide-stone-100">
            {d.recent.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <Link href={`/enquiries/${e.id}`} className="block truncate text-sm font-medium text-stone-900 hover:text-emerald-800">{e.productInterest}</Link>
                  <p className="text-xs text-stone-500">{e.customer.name} · {formatDate(e.receivedAt)} · {e.assignedTo?.name ?? "Unassigned"}</p>
                </div>
                <StageBadge stage={e.stage} />
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Enquiries by source (90 days)">
          {d.bySource.length === 0 ? (
            <p className="text-sm text-stone-500">No enquiries yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {d.bySource.map((s) => (
                <li key={s.source}>
                  <div className="flex justify-between text-xs">
                    <span className="text-stone-700">{SOURCE_LABELS[s.source]}</span>
                    <span className="font-medium tabular-nums text-stone-900">{s.count}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-stone-100">
                    <div className="h-1.5 rounded-full bg-stone-500" style={{ width: `${(s.count / maxSource) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 border-t border-stone-100 pt-3 text-xs text-stone-500">{d.customers} customers on file</p>
        </Card>
      </div>
    </div>
  );
}

function Kpi({ label, value, href, hint, alert }: { label: string; value: React.ReactNode; href?: string; hint?: string; alert?: boolean }) {
  const body = (
    <div className="h-full rounded-xl border border-stone-200 bg-white px-4 py-3 shadow-sm transition hover:border-stone-300">
      <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${alert ? "text-red-600" : "text-stone-900"}`}>{value}</p>
      {hint && <p className="text-xs text-stone-500">{hint}</p>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div>
      <div className="grid grid-cols-3 gap-6"><Skeleton className="col-span-2 h-72" /><Skeleton className="h-72" /></div>
    </div>
  );
}
