import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { AGE_GROUPS, DESTINATIONS, EFFORT_LEVELS, LEAD_SOURCES, STAGES, STATUSES, TRIP_TYPES, labelOf } from "@/lib/constants";
import { customerWhere, filtersToQuery, parseFilters } from "@/lib/queries/customers";
import { formatDate, formatDateTime } from "@/lib/time";
import { formatPhone } from "@/lib/phone";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { ModalForm } from "@/components/client";
import { addFilteredToList } from "@/app/actions/customers";

export const metadata = { title: "לקוחות" };

const PAGE = 50;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const f = parseFilters(sp);
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  const where = customerWhere(f, user.id);
  const [total, customers, reps, trips, lists] = await Promise.all([
    db.customer.count({ where }),
    db.customer.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: {
        owner: true,
        inquiries: { orderBy: { createdAt: "desc" }, take: 1, include: { trips: true } },
        tasks: { where: { status: "OPEN" }, orderBy: { dueAt: "asc" }, take: 1 },
        // The latest unfinished website registration
        checkouts: { where: { completedAt: null }, orderBy: { updatedAt: "desc" }, take: 1 },
      },
    }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db.trip.findMany({ orderBy: { internalName: "asc" } }),
    db.list.findMany({ orderBy: { name: "asc" } }),
  ]);
  const query = filtersToQuery(f);
  const hasFilters = Object.keys(f).length > 0;
  const now = new Date();

  const sel = (name: keyof typeof f, label: string, options: { key: string; label: string }[]) => (
    <select name={name} defaultValue={f[name] ?? ""} className="input">
      <option value="">{label}</option>
      {options.map((o) => (
        <option key={o.key} value={o.key}>{o.label}</option>
      ))}
    </select>
  );

  return (
    <div>
      <PageHeader
        title="לקוחות"
        subtitle={`${total.toLocaleString("he-IL")} לקוחות${hasFilters ? " תואמים לסינון" : ""}`}
        actions={
          <>
            <a href={`/api/export/customers${query}`} className="btn-secondary">ייצוא לאקסל</a>
            <ModalForm trigger="הוספת המסוננים לרשימה" title="הוספת כל הלקוחות המסוננים לרשימה" action={addFilteredToList} submitText="הוספה">
              <input type="hidden" name="query" value={query.slice(1)} />
              <p className="text-sm text-zinc-600">{total} לקוחות יתווספו לרשימה שתבחר. אם לרשימה מחוברת סדרת מסרים – הם ירשמו אליה אוטומטית.</p>
              <select name="listId" className="input" required defaultValue="">
                <option value="" disabled>בחירת רשימה…</option>
                {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </ModalForm>
            <Link href="/customers/new" className="btn-primary">+ ליד חדש</Link>
          </>
        }
      />

      <Card className="mb-4" bodyClass="p-3">
        <form className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
          <input name="q" defaultValue={f.q} placeholder="חיפוש חופשי…" className="input col-span-2" />
          {sel("stage", "כל השלבים", STAGES)}
          <select name="status" defaultValue={f.status ?? ""} className="input">
            <option value="">כל הסטטוסים</option>
            {STAGES.map((s) => (
              <optgroup key={s.key} label={s.label}>
                {STATUSES.filter((x) => x.stage === s.key).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
              </optgroup>
            ))}
          </select>
          <select name="owner" defaultValue={f.owner ?? ""} className="input">
            <option value="">כל הנציגים</option>
            <option value="me">שלי</option>
            <option value="none">ללא נציג</option>
            {reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          {sel("source", "כל המקורות", LEAD_SOURCES)}
          {sel("destination", "כל היעדים", DESTINATIONS)}
          {sel("tripType", "סוג טיול", TRIP_TYPES)}
          {sel("effort", "דרגת מאמץ", EFFORT_LEVELS)}
          {sel("ageGroup", "קבוצת גיל", AGE_GROUPS)}
          {sel("sorted", "ממוינים / לא", [{ key: "yes", label: "ממוינים" }, { key: "no", label: "לא ממוינים" }])}
          {sel("interestTrip", "מתעניינים בטיול", trips.map((t) => ({ key: t.id, label: t.internalName })))}
          {sel("purchasedTrip", "רכשו טיול", trips.map((t) => ({ key: t.id, label: t.internalName })))}
          {sel("active", "פניה פעילה/ישנה", [{ key: "yes", label: "פניה פעילה (60 יום)" }, { key: "no", label: "ישנה מעל 60 יום" }])}
          {sel("consent", "הרשאת דיוור", [{ key: "WHATSAPP", label: "מורשה ווצאפ" }, { key: "SMS", label: "מורשה SMS" }, { key: "EMAIL", label: "מורשה מייל" }, { key: "BLOCKED", label: "חסומים" }])}
          {sel("list", "ברשימה", lists.map((l) => ({ key: l.id, label: l.name })))}
          <div className="col-span-2 flex gap-2">
            <button className="btn-primary flex-1">סינון</button>
            {hasFilters && <Link href="/customers" className="btn-ghost">ניקוי</Link>}
          </div>
        </form>
      </Card>

      <div className="card overflow-x-auto">
        {customers.length === 0 ? (
          <div className="p-6"><Empty>לא נמצאו לקוחות</Empty></div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>שם</th>
                <th>טלפון</th>
                <th>ישוב</th>
                <th>סטטוס פניה אחרונה</th>
                <th>טיולים</th>
                <th>נציג</th>
                <th>מקור</th>
                <th>תזכורת הבאה</th>
                <th>נוצר</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => {
                const inq = c.inquiries[0];
                const task = c.tasks[0];
                const reg = c.checkouts[0];
                return (
                  <tr key={c.id}>
                    <td className="text-zinc-400">{c.number}</td>
                    <td>
                      <Link href={`/customers/${c.id}`} className="font-medium link">{c.firstName} {c.lastName}</Link>
                      {c.blocked && <Badge color="red" className="ms-1">חסום</Badge>}
                    </td>
                    <td dir="ltr" className="text-right whitespace-nowrap">{formatPhone(c.mobile1)}</td>
                    <td>{c.city}</td>
                    <td>{inq ? <StatusBadge status={inq.status} withStage /> : <span className="text-zinc-400">—</span>}</td>
                    <td className="max-w-48 text-xs text-zinc-600">
                      {inq?.trips.map((t) => t.internalName).join(", ") || reg?.tripName}
                      {reg?.departureDate && <div className="text-zinc-500">הרשמה באתר: {reg.tripName && (inq?.trips.length ?? 0) > 1 ? `${reg.tripName} · ` : ""}{reg.departureDate}</div>}
                    </td>
                    <td className="whitespace-nowrap">{c.owner?.name ?? <span className="text-zinc-400">—</span>}</td>
                    <td className="whitespace-nowrap text-xs">{labelOf(LEAD_SOURCES, c.source)}</td>
                    <td className={`whitespace-nowrap text-xs ${task && task.dueAt < now ? "font-semibold text-red-600" : ""}`}>{task ? formatDateTime(task.dueAt) : ""}</td>
                    <td className="whitespace-nowrap text-xs text-zinc-500">{formatDate(c.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {total > PAGE && (
        <div className="mt-4 flex items-center justify-center gap-2 text-sm">
          {page > 1 && <Link className="btn-secondary btn-sm" href={`/customers${filtersToQuery(f, { page: String(page - 1) })}`}>הקודם</Link>}
          <span className="text-zinc-500">עמוד {page} מתוך {Math.ceil(total / PAGE)}</span>
          {page * PAGE < total && <Link className="btn-secondary btn-sm" href={`/customers${filtersToQuery(f, { page: String(page + 1) })}`}>הבא</Link>}
        </div>
      )}
    </div>
  );
}
