import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { addDays, formatDateTime, israelParts, israelTime, relativeTime, monthStart } from "@/lib/time";
import { CALL_OUTCOMES, labelOf, LEAD_SOURCES, statusesOfStage } from "@/lib/constants";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";
import { TaskRow } from "@/components/tasks";
import { RefreshEvery } from "@/components/client";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const team = sp.scope === "team" && user.role === "ADMIN";
  const mine = team ? {} : { assigneeId: user.id };
  const ownerFilter = team ? {} : { ownerId: user.id };

  const now = new Date();
  const p = israelParts(now);
  const endOfDay = israelTime(p.year, p.month, p.day, 23, 59);

  const [overdue, today, upcoming, newLeads, inbound, activeCount, regMonth, reps] = await Promise.all([
    db.task.findMany({ where: { ...mine, status: "OPEN", dueAt: { lt: now } }, orderBy: { dueAt: "asc" }, include: { customer: true, assignee: true }, take: 50 }),
    db.task.findMany({ where: { ...mine, status: "OPEN", dueAt: { gte: now, lte: endOfDay } }, orderBy: { dueAt: "asc" }, include: { customer: true, assignee: true } }),
    db.task.count({ where: { ...mine, status: "OPEN", dueAt: { gt: endOfDay, lte: addDays(now, 7) } } }),
    db.inquiry.findMany({ where: { ...ownerFilter, status: "NEW" }, orderBy: { createdAt: "asc" }, include: { customer: true, trips: true }, take: 20 }),
    db.interaction.findMany({
      where: { direction: "IN", type: { in: ["WHATSAPP", "SMS", "EMAIL", "CALL", "FORM"] }, createdAt: { gte: addDays(now, -3) }, customer: team ? {} : { ownerId: user.id } },
      orderBy: { createdAt: "desc" },
      include: { customer: true },
      take: 15,
    }),
    db.inquiry.count({ where: { ...ownerFilter, closedAt: null, status: { in: [...statusesOfStage("NEW"), ...statusesOfStage("PROCESS")].map((s) => s.key) } } }),
    db.order.count({ where: { status: { not: "CANCELED" }, createdAt: { gte: monthStart(now) }, ...(team ? {} : { createdById: user.id }) } }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  const repOpts = reps.map((r) => ({ id: r.id, name: r.name }));

  return (
    <div>
      <RefreshEvery seconds={60} />
      <PageHeader
        title={team ? "דשבורד צוות" : `שלום ${user.name.split(" ")[0]} 👋`}
        subtitle="תזכורות פולואפ, לידים חדשים והודעות נכנסות"
        actions={
          user.role === "ADMIN" && (
            <div className="flex gap-1">
              <Link href="/" className={!team ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>שלי</Link>
              <Link href="/?scope=team" className={team ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>כל הצוות</Link>
            </div>
          )
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="תזכורות באיחור" value={overdue.length} tone={overdue.length ? "red" : undefined} href="/tasks?range=overdue" />
        <Stat label="תזכורות להיום" value={today.length} tone="amber" href="/tasks?range=today" />
        <Stat label="ב-7 הימים הקרובים" value={upcoming} href="/tasks?range=week" />
        <Stat label="לידים חדשים שטרם טופלו" value={newLeads.length} tone={newLeads.length ? "brand" : undefined} href={`/customers?status=NEW${team ? "" : "&owner=me"}`} />
        <Stat label="פניות פעילות בפייפליין" value={activeCount} href="/pipeline" />
        <Stat label="הרשמות החודש" value={regMonth} href="/orders" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          <Card title={<span className="text-red-700">באיחור ({overdue.length})</span>}>
            <div className="space-y-2">
              {overdue.length === 0 ? <Empty>אין תזכורות באיחור 🎉</Empty> : overdue.map((t) => <TaskRow key={t.id} task={t} reps={repOpts} showAssignee={team} />)}
            </div>
          </Card>
          <Card title={`להיום (${today.length})`}>
            <div className="space-y-2">
              {today.length === 0 ? <Empty>אין תזכורות נוספות להיום</Empty> : today.map((t) => <TaskRow key={t.id} task={t} reps={repOpts} showAssignee={team} />)}
            </div>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="לידים חדשים – שיחת מיון" actions={<Link href="/pipeline" className="text-xs link">לפייפליין</Link>}>
            {newLeads.length === 0 ? (
              <Empty>אין לידים חדשים</Empty>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {newLeads.map((i) => (
                  <li key={i.id} className="flex items-center gap-2 py-2 text-sm">
                    <Link href={`/customers/${i.customerId}`} className="font-medium link">{i.customer.firstName} {i.customer.lastName}</Link>
                    <span className="truncate text-xs text-zinc-500">{i.trips.map((t) => t.internalName).join(", ") || labelOf(LEAD_SOURCES, i.source)}</span>
                    <span className="ms-auto whitespace-nowrap text-xs text-zinc-400">{relativeTime(i.createdAt, now)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="הודעות ופניות נכנסות (3 ימים)">
            {inbound.length === 0 ? (
              <Empty>אין הודעות נכנסות</Empty>
            ) : (
              <ul className="space-y-2">
                {inbound.map((m) => (
                  <li key={m.id} className="rounded-lg border border-zinc-100 p-2 text-sm">
                    <div className="flex items-center gap-2 text-xs">
                      <Link href={`/customers/${m.customerId}?tab=${["WHATSAPP", "SMS", "EMAIL"].includes(m.type) ? m.type : "overview"}`} className="font-semibold link">{m.customer.firstName} {m.customer.lastName}</Link>
                      <Badge color={m.type === "WHATSAPP" ? "emerald" : m.type === "CALL" ? "sky" : "zinc"}>{m.type === "CALL" ? labelOf(CALL_OUTCOMES, m.callOutcome) : m.type === "FORM" ? "טופס" : m.type === "EMAIL" ? "מייל" : m.type === "SMS" ? "SMS" : "ווצאפ"}</Badge>
                      <span className="ms-auto text-zinc-400">{formatDateTime(m.createdAt)}</span>
                    </div>
                    {m.body && <div className="mt-1 line-clamp-2 text-zinc-700">{m.body}</div>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
