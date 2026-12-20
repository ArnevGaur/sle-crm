import "server-only";
import { db } from "@/lib/db";
import { OPEN_STAGES, STAGES } from "@/lib/labels";
import { todayDbDate } from "@/lib/time";

export async function dashboardData(userId: string) {
  const today = todayDbDate();
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  const openWhere = { stage: { in: OPEN_STAGES } };

  const [byStage, newThisWeek, overdue, closed90, myDue, recent, bySource, customers, quoted] = await Promise.all([
    db.enquiry.groupBy({ by: ["stage"], _count: { _all: true } }),
    db.enquiry.count({ where: { receivedAt: { gte: weekAgo } } }),
    db.enquiry.count({ where: { ...openWhere, nextFollowUpOn: { lt: today } } }),
    db.enquiry.groupBy({ by: ["stage"], where: { stage: { in: ["CONVERTED", "LOST"] }, closedAt: { gte: ninetyDaysAgo } }, _count: { _all: true } }),
    db.enquiry.findMany({
      where: { ...openWhere, assignedToId: userId, nextFollowUpOn: { lte: today } },
      orderBy: { nextFollowUpOn: "asc" },
      take: 10,
      select: { id: true, code: true, productInterest: true, nextFollowUpOn: true, stage: true, customer: { select: { name: true } } },
    }),
    db.enquiry.findMany({
      orderBy: { receivedAt: "desc" },
      take: 8,
      select: { id: true, code: true, productInterest: true, stage: true, receivedAt: true, customer: { select: { name: true } }, assignedTo: { select: { name: true } } },
    }),
    db.enquiry.groupBy({ by: ["source"], where: { receivedAt: { gte: ninetyDaysAgo } }, _count: { _all: true }, orderBy: { _count: { source: "desc" } } }),
    db.customer.count(),
    // Value of quotations sent and waiting on the customer: the money in the pipeline.
    db.quotation.groupBy({ by: ["currency"], where: { status: { in: ["SENT", "VIEWED"] } }, _sum: { grandTotal: true }, _count: { _all: true } }),
  ]);

  const stageCounts = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<(typeof STAGES)[number], number>;
  for (const row of byStage) stageCounts[row.stage] = row._count._all;
  const converted = closed90.find((r) => r.stage === "CONVERTED")?._count._all ?? 0;
  const lost = closed90.find((r) => r.stage === "LOST")?._count._all ?? 0;

  return {
    stageCounts,
    openCount: OPEN_STAGES.reduce((n, s) => n + stageCounts[s], 0),
    newThisWeek,
    overdue,
    conversionRate: converted + lost > 0 ? converted / (converted + lost) : null,
    converted,
    lost,
    myDue,
    recent,
    bySource: bySource.map((r) => ({ source: r.source, count: r._count._all })),
    customers,
    today,
    awaitingReply: quoted
      .map((q) => ({ currency: q.currency, amount: Number(q._sum.grandTotal ?? 0), count: q._count._all }))
      .sort((a) => (a.currency === "INR" ? -1 : 1)),
  };
}
