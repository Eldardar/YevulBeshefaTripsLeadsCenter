import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { STAGES, statusesOfStage, statusLabel } from "@/lib/constants";
import { addDays, daysSince, formatDateTime } from "@/lib/time";
import { PageHeader } from "@/components/ui";
import { Kanban, type KanbanColumn } from "@/components/kanban";
import { moveToStage } from "@/app/actions/customers";

export const metadata = { title: "פייפליין פניות" };

const PER_COLUMN = 60;

export default async function PipelinePage({ searchParams }: { searchParams: Promise<{ owner?: string; trip?: string; status?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const owner = sp.owner ?? "";
  const base: Prisma.InquiryWhereInput = {};
  if (owner === "me") base.ownerId = user.id;
  else if (owner) base.ownerId = owner;
  if (sp.trip) base.trips = { some: { id: sp.trip } };

  const [reps, trips] = await Promise.all([
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db.trip.findMany({ orderBy: { internalName: "asc" } }),
  ]);

  const now = new Date();
  const columns: KanbanColumn[] = await Promise.all(
    STAGES.map(async (st) => {
      const where: Prisma.InquiryWhereInput = {
        ...base,
        status: { in: statusesOfStage(st.key).map((s) => s.key) },
        // Closed column: only the last 30 days; registered: hide old returned travelers
        ...(st.key === "CLOSED" ? { closedAt: { gte: addDays(now, -30) } } : {}),
        ...(st.key === "REGISTERED" ? { statusAt: { gte: addDays(now, -120) } } : {}),
      };
      const [total, rows] = await Promise.all([
        db.inquiry.count({ where }),
        db.inquiry.findMany({
          where,
          orderBy: { statusAt: "desc" },
          take: PER_COLUMN,
          include: { customer: true, owner: true, trips: true, tasks: { where: { status: "OPEN" }, orderBy: { dueAt: "asc" }, take: 1 } },
        }),
      ]);
      return {
        key: st.key,
        label: st.label,
        hint: st.hint,
        color: st.color,
        firstStatus: statusesOfStage(st.key)[st.key === "NEW" ? 0 : 0].key,
        total,
        cards: rows.map((r) => ({
          id: r.id,
          customerId: r.customerId,
          name: `${r.customer.firstName} ${r.customer.lastName}`,
          status: r.status,
          statusLabel: statusLabel(r.status),
          owner: r.owner?.name ?? null,
          trips: r.trips.map((t) => t.internalName).join(", "),
          ageDays: daysSince(r.createdAt, now),
          nextTask: r.tasks[0] ? formatDateTime(r.tasks[0].dueAt) : null,
          overdue: !!r.tasks[0] && r.tasks[0].dueAt < now,
        })),
      };
    }),
  );

  return (
    <div>
      <PageHeader
        title="פייפליין פניות"
        subtitle="גררו כרטיס בין העמודות כדי להעביר שלב, או עדכנו סטטוס מפורט בכרטיס הלקוח"
        actions={
          <form className="flex flex-wrap gap-2">
            <select name="owner" defaultValue={owner} className="input w-auto">
              <option value="">כל הנציגים</option>
              <option value="me">שלי</option>
              {reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <select name="trip" defaultValue={sp.trip ?? ""} className="input w-auto">
              <option value="">כל הטיולים</option>
              {trips.map((t) => <option key={t.id} value={t.id}>{t.internalName}</option>)}
            </select>
            <button className="btn-secondary">סינון</button>
            {(owner || sp.trip) && <Link href="/pipeline" className="btn-ghost">ניקוי</Link>}
          </form>
        }
      />
      <Kanban columns={columns} move={moveToStage} />
    </div>
  );
}
