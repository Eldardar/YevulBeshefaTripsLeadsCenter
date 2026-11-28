import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { addDays, israelParts, israelTime } from "@/lib/time";
import { Empty, PageHeader } from "@/components/ui";
import { TaskRow } from "@/components/tasks";

export const metadata = { title: "תזכורות ומשימות" };

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ who?: string; range?: string; status?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const who = sp.who ?? "me";
  const range = sp.range ?? "open";
  const status = sp.status ?? "OPEN";
  const now = new Date();
  const p = israelParts(now);
  const endOfDay = israelTime(p.year, p.month, p.day, 23, 59);

  const where: Prisma.TaskWhereInput = { status };
  if (who === "me") where.assigneeId = user.id;
  else if (who !== "all") where.assigneeId = who;
  if (range === "overdue") where.dueAt = { lt: now };
  if (range === "today") where.dueAt = { lte: endOfDay };
  if (range === "week") where.dueAt = { lte: addDays(now, 7) };

  const [tasks, reps] = await Promise.all([
    db.task.findMany({ where, orderBy: { dueAt: status === "OPEN" ? "asc" : "desc" }, include: { customer: true, assignee: true }, take: 300 }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  const q = (o: Record<string, string>) => `/tasks?${new URLSearchParams({ who, range, status, ...o })}`;
  const chip = (active: boolean, href: string, label: string) => (
    <Link href={href} className={active ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>{label}</Link>
  );

  return (
    <div>
      <PageHeader title="תזכורות פולואפ ומשימות" subtitle={`${tasks.length} תזכורות`} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {chip(who === "me", q({ who: "me" }), "שלי")}
        {chip(who === "all", q({ who: "all" }), "כל הצוות")}
        <span className="mx-2 h-5 w-px bg-zinc-300" />
        {chip(range === "overdue", q({ range: "overdue" }), "באיחור")}
        {chip(range === "today", q({ range: "today" }), "עד סוף היום")}
        {chip(range === "week", q({ range: "week" }), "השבוע")}
        {chip(range === "open", q({ range: "open" }), "הכל")}
        <span className="mx-2 h-5 w-px bg-zinc-300" />
        {chip(status === "OPEN", q({ status: "OPEN" }), "פתוחות")}
        {chip(status === "DONE", q({ status: "DONE" }), "בוצעו")}
      </div>
      <div className="flex flex-wrap gap-1 text-xs mb-4">
        {reps.map((r) => <Link key={r.id} href={q({ who: r.id })} className={who === r.id ? "btn-primary btn-sm" : "btn-ghost btn-sm"}>{r.name}</Link>)}
      </div>
      <div className="space-y-2">
        {tasks.length === 0 ? <Empty>אין תזכורות</Empty> : tasks.map((t) => <TaskRow key={t.id} task={t} reps={reps} showAssignee={who !== "me"} />)}
      </div>
    </div>
  );
}
