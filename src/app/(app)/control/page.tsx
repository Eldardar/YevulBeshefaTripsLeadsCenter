import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { BARREN_STATUSES, CALL_OUTCOMES, DESTINATIONS, DOCUMENT_KINDS, LEAD_SOURCES, PRESENCE, REQUIRED_DOCUMENTS, labelOf } from "@/lib/constants";
import { addDays, formatDate, formatTime, israelParts, israelTime, startOfIsraelDay } from "@/lib/time";
import { departureStats } from "@/lib/queries/trips";
import { Badge, Card, Empty, Field, PageHeader, Select, Stat, TabLinks } from "@/components/ui";
import { ActionButton, ModalForm, RefreshEvery } from "@/components/client";
import { Bar, Columns } from "@/components/bars";
import { remindDocuments, saveSpend } from "../../actions/admin";

export const metadata = { title: "לוח בקרה" };

const HE_MONTHS = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"];
const hours = (ms: number) => (ms / 3600000).toFixed(1);

export default async function ControlPage({ searchParams }: { searchParams: Promise<{ tab?: string; days?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const tab = sp.tab ?? "team";
  const now = new Date();

  return (
    <div>
      <RefreshEvery seconds={tab === "team" ? 30 : 300} />
      <PageHeader title="לוח בקרה" subtitle="בקרת עובדים, מצב הרשמה, קמפיינים, סטטיסטיקות שיחות ומעקב מסמכים" />
      <div className="mb-4">
        <TabLinks
          active={tab}
          tabs={[
            { key: "team", label: "בקרת עובדים", href: "/control?tab=team" },
            { key: "trips", label: "מצב הרשמה לטיולים", href: "/control?tab=trips" },
            { key: "campaigns", label: "דוח קמפיינים", href: "/control?tab=campaigns" },
            { key: "calls", label: "סטטיסטיקות שיחות", href: "/control?tab=calls" },
            { key: "docs", label: "מעקב מסמכים", href: "/control?tab=docs" },
          ]}
        />
      </div>
      {tab === "team" && <Team now={now} />}
      {tab === "trips" && <Trips />}
      {tab === "campaigns" && <Campaigns now={now} />}
      {tab === "calls" && <Calls now={now} days={parseInt(sp.days ?? "30", 10) || 30} />}
      {tab === "docs" && <Docs now={now} />}
    </div>
  );
}

async function Team({ now }: { now: Date }) {
  const today = startOfIsraelDay(now);
  const p = israelParts(now);
  const month = israelTime(p.year, p.month, 1);
  const [users, shifts, callsToday] = await Promise.all([
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db.shift.findMany({ where: { clockIn: { gte: addDays(month, -1) } }, orderBy: { clockIn: "desc" } }),
    db.interaction.groupBy({ by: ["authorId"], where: { type: "CALL", createdAt: { gte: today } }, _count: true }),
  ]);
  const online = (u: (typeof users)[number]) => !!u.lastSeenAt && now.getTime() - u.lastSeenAt.getTime() < 90_000;
  const worked = (uid: string, from: Date) =>
    shifts.filter((s) => s.userId === uid && (s.clockOut ?? now) > from).reduce((sum, s) => sum + ((s.clockOut ?? now).getTime() - Math.max(s.clockIn.getTime(), from.getTime())), 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="מחוברים כעת" value={users.filter(online).length} tone="brand" />
        <Stat label="בשיחה" value={users.filter((u) => online(u) && u.presence === "IN_CALL").length} tone="amber" />
        <Stat label="במשמרת" value={new Set(shifts.filter((s) => !s.clockOut).map((s) => s.userId)).size} />
        <Stat label="שיחות היום" value={callsToday.reduce((s, c) => s + c._count, 0)} />
      </div>
      <Card title="נציגים בזמן אמת" bodyClass="p-0">
        <table className="table">
          <thead><tr><th>נציג</th><th>מחובר</th><th>סטטוס</th><th>משמרת</th><th>שעות היום</th><th>שעות החודש</th><th>שיחות היום</th></tr></thead>
          <tbody>
            {users.map((u) => {
              const open = shifts.find((s) => s.userId === u.id && !s.clockOut);
              const on = online(u);
              return (
                <tr key={u.id}>
                  <td className="font-medium">{u.name} {u.role === "ADMIN" && <Badge>מנהל</Badge>}</td>
                  <td>{on ? <Badge color="emerald">● מחובר</Badge> : <Badge>○ לא מחובר</Badge>}</td>
                  <td>{on ? <Badge color={u.presence === "IN_CALL" ? "amber" : u.presence === "BREAK" ? "zinc" : "sky"}>{labelOf(PRESENCE, u.presence)}</Badge> : "—"}</td>
                  <td className="text-xs">{open ? `נכנס ב-${formatTime(open.clockIn)}` : "—"}</td>
                  <td className="tabular-nums">{hours(worked(u.id, today))}</td>
                  <td className="tabular-nums">{hours(worked(u.id, month))}</td>
                  <td className="tabular-nums">{callsToday.find((c) => c.authorId === u.id)?._count ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <Card title="שעון נוכחות – משמרות אחרונות" bodyClass="p-0">
        <table className="table">
          <thead><tr><th>נציג</th><th>תאריך</th><th>כניסה</th><th>יציאה</th><th>שעות</th></tr></thead>
          <tbody>
            {shifts.slice(0, 40).map((s) => (
              <tr key={s.id}>
                <td>{users.find((u) => u.id === s.userId)?.name}</td>
                <td>{formatDate(s.clockIn)}</td>
                <td>{formatTime(s.clockIn)}</td>
                <td>{s.clockOut ? formatTime(s.clockOut) : <Badge color="emerald">במשמרת</Badge>}</td>
                <td className="tabular-nums">{hours((s.clockOut ?? now).getTime() - s.clockIn.getTime())}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

async function Trips() {
  const deps = await departureStats({ status: { in: ["OPEN", "SOLD_OUT"] } });
  return (
    <Card title="מעקב מצב ההרשמה לכל טיול" bodyClass="p-0">
      <table className="table">
        <thead><tr><th>יעד</th><th>שם הטיול (פנימי)</th><th>תאריך יציאה</th><th>מספר נרשמים</th><th>משתתפים</th><th>מקומות פנויים</th><th></th></tr></thead>
        <tbody>
          {deps.map((d) => (
            <tr key={d.id}>
              <td>{labelOf(DESTINATIONS, d.trip.destination)}</td>
              <td><Link href={`/trips/${d.tripId}`} className="link">{d.trip.internalName}</Link></td>
              <td>{formatDate(d.startDate)}</td>
              <td className="tabular-nums">{d.registrants}</td>
              <td><Bar value={d.taken} max={d.capacity} title={`${d.taken} מתוך ${d.capacity}`} /></td>
              <td className={d.free === 0 ? "font-semibold text-red-600" : d.free <= 3 ? "font-semibold text-amber-700" : ""}>{d.free === 0 ? "סולד אאוט" : d.free}</td>
              <td><Link href={`/orders?departure=${d.id}`} className="text-xs link">נרשמים</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

async function Campaigns({ now }: { now: Date }) {
  const p = israelParts(now);
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(p.year, p.month - 1 - (5 - i), 1));
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 };
  });
  const from = israelTime(months[0].y, months[0].m, 1);
  const [inquiries, spend, purchases] = await Promise.all([
    db.inquiry.findMany({ where: { createdAt: { gte: from } }, select: { source: true, createdAt: true, status: true, _count: { select: { orders: { where: { status: { not: "CANCELED" } } } } } } }),
    db.campaignSpend.findMany({ where: { month: { gte: new Date(Date.UTC(months[0].y, months[0].m - 1, 1)) } } }),
    db.order.groupBy({ by: ["channel"], where: { status: { not: "CANCELED" }, createdAt: { gte: israelTime(p.year, p.month, 1) } }, _count: true, _sum: { totalAmount: true } }),
  ]);
  const key = (d: Date) => {
    const x = israelParts(d);
    return `${x.year}-${x.month}`;
  };
  const sources = [...new Set([...inquiries.map((i) => i.source), ...spend.map((s) => s.source)])];
  const rows = sources.map((src) => {
    const inq = inquiries.filter((i) => i.source === src);
    const leads = inq.length;
    const barren = inq.filter((i) => BARREN_STATUSES.includes(i.status)).length;
    const conv = inq.filter((i) => i._count.orders > 0).length;
    const cost = spend.filter((s) => s.source === src).reduce((a, s) => a + s.amount, 0);
    return { src, leads, barren, conv, cost };
  }).sort((a, b) => b.leads - a.leads);
  const monthly = months.map(({ y, m }) => {
    const inq = inquiries.filter((i) => key(i.createdAt) === `${y}-${m}`);
    const cost = spend.filter((s) => s.month.getUTCFullYear() === y && s.month.getUTCMonth() + 1 === m).reduce((a, s) => a + s.amount, 0);
    return { label: `${HE_MONTHS[m - 1]} ${String(y).slice(2)}`, leads: inq.length, conv: inq.filter((i) => i._count.orders > 0).length, cost };
  });
  const maxLeads = Math.max(1, ...rows.map((r) => r.leads));
  const money = (n: number) => `₪${Math.round(n).toLocaleString("he-IL")}`;
  const thisMonth = new Date(Date.UTC(p.year, p.month - 1, 1)).toISOString().slice(0, 7);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="כמות לידים חודשית">
          <Columns data={monthly.map((m) => ({ label: m.label, value: m.leads }))} />
        </Card>
        <Card title="המרות חודשיות ועלויות">
          <table className="table">
            <thead><tr><th>חודש</th><th>לידים</th><th>המרות</th><th>% המרה</th><th>הוצאה</th><th>עלות ללקוח</th></tr></thead>
            <tbody>
              {monthly.map((m) => (
                <tr key={m.label}>
                  <td>{m.label}</td>
                  <td className="tabular-nums">{m.leads}</td>
                  <td className="tabular-nums">{m.conv}</td>
                  <td className="tabular-nums">{m.leads ? Math.round((m.conv / m.leads) * 100) : 0}%</td>
                  <td className="tabular-nums">{money(m.cost)}</td>
                  <td className="tabular-nums">{m.conv ? money(m.cost / m.conv) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
      <Card
        title="פילוח לפי מקור ליד (6 חודשים אחרונים)"
        actions={
          <ModalForm trigger="עדכון הוצאות קמפיין" triggerClass="btn-secondary btn-sm" title="הוצאה חודשית לפי מקור" action={saveSpend}>
            <Field label="מקור"><Select name="source" options={LEAD_SOURCES} defaultValue="FACEBOOK_FORM" /></Field>
            <Field label="חודש"><input type="month" name="month" defaultValue={thisMonth} className="input" required /></Field>
            <Field label="סכום (₪)"><input name="amount" inputMode="numeric" className="input" required /></Field>
          </ModalForm>
        }
        bodyClass="p-0 overflow-x-auto"
      >
        <table className="table">
          <thead><tr><th>מקור</th><th>לידים</th><th>לידים עקרים</th><th>איכות (רלוונטיים)</th><th>המרות</th><th>הוצאה</th><th>עלות לליד</th><th>עלות ללקוח</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.src}>
                <td>{labelOf(LEAD_SOURCES, r.src)}</td>
                <td><Bar value={r.leads} max={maxLeads} /></td>
                <td className="tabular-nums">{r.barren}</td>
                <td className="tabular-nums">{r.leads ? Math.round(((r.leads - r.barren) / r.leads) * 100) : 0}%</td>
                <td className="tabular-nums">{r.conv}</td>
                <td className="tabular-nums">{money(r.cost)}</td>
                <td className="tabular-nums">{r.cost && r.leads ? money(r.cost / r.leads) : "—"}</td>
                <td className="tabular-nums">{r.cost && r.conv ? money(r.cost / r.conv) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="רכישות החודש לפי ערוץ">
        <div className="grid grid-cols-2 gap-3">
          {["PHONE", "WEBSITE"].map((ch) => {
            const g = purchases.find((x) => x.channel === ch);
            return <Stat key={ch} label={ch === "PHONE" ? "רכישה טלפונית" : "רכישה עצמאית באתר"} value={g?._count ?? 0} hint={money(g?._sum.totalAmount ?? 0)} />;
          })}
        </div>
      </Card>
    </div>
  );
}

async function Calls({ now, days }: { now: Date; days: number }) {
  const from = addDays(now, -days);
  const [calls, users] = await Promise.all([
    db.interaction.findMany({ where: { type: "CALL", createdAt: { gte: from } }, select: { callOutcome: true, authorId: true, customer: { select: { source: true } } } }),
    db.user.findMany({ orderBy: { name: "asc" } }),
  ]);
  const outcomes = CALL_OUTCOMES.filter((o) => calls.some((c) => c.callOutcome === o.key));
  const max = Math.max(1, ...outcomes.map((o) => calls.filter((c) => c.callOutcome === o.key).length));
  const reps = users.filter((u) => calls.some((c) => c.authorId === u.id));
  const sources = [...new Set(calls.map((c) => c.customer.source))];
  const count = (pred: (c: (typeof calls)[number]) => boolean) => calls.filter(pred).length;

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {[7, 30, 90].map((d) => <Link key={d} href={`/control?tab=calls&days=${d}`} className={d === days ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>{d} ימים</Link>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={`תוצאות שיחות (${calls.length} שיחות)`}>
          {outcomes.length === 0 ? <Empty>אין שיחות בטווח</Empty> : (
            <table className="table">
              <tbody>
                {outcomes.map((o) => (
                  <tr key={o.key}><td>{o.label}</td><td><Bar value={count((c) => c.callOutcome === o.key)} max={max} /></td></tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="לפי מקור הליד">
          <table className="table">
            <thead><tr><th>מקור</th><th>שיחות</th><th>ענו</th><th>רכשו</th></tr></thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s}>
                  <td>{labelOf(LEAD_SOURCES, s)}</td>
                  <td className="tabular-nums">{count((c) => c.customer.source === s)}</td>
                  <td className="tabular-nums">{count((c) => c.customer.source === s && !!c.callOutcome?.startsWith("ANSWERED"))}</td>
                  <td className="tabular-nums">{count((c) => c.customer.source === s && c.callOutcome === "ANSWERED_PURCHASED")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
      <Card title="לפי נציג" bodyClass="p-0 overflow-x-auto">
        <table className="table">
          <thead><tr><th>תוצאה</th>{reps.map((r) => <th key={r.id}>{r.name}</th>)}</tr></thead>
          <tbody>
            {outcomes.map((o) => (
              <tr key={o.key}><td>{o.label}</td>{reps.map((r) => <td key={r.id} className="tabular-nums">{count((c) => c.authorId === r.id && c.callOutcome === o.key)}</td>)}</tr>
            ))}
            <tr className="font-semibold"><td>סה״כ</td>{reps.map((r) => <td key={r.id} className="tabular-nums">{count((c) => c.authorId === r.id)}</td>)}</tr>
          </tbody>
        </table>
      </Card>
    </div>
  );
}

async function Docs({ now }: { now: Date }) {
  const orders = await db.order.findMany({
    where: { status: { in: ["CONFIRMED", "PENDING"] }, departure: { startDate: { gte: addDays(now, -1) } } },
    orderBy: { departure: { startDate: "asc" } },
    include: { customer: true, departure: { include: { trip: true } }, documents: { select: { kind: true } } },
  });
  const missing = orders
    .map((o) => ({ o, miss: REQUIRED_DOCUMENTS.filter((k) => !o.documents.some((d) => d.kind === k)) }))
    .filter((x) => x.miss.length > 0);
  return (
    <Card title={`נרשמים שלא שלחו מסמכים (${missing.length})`} bodyClass="p-0">
      {missing.length === 0 ? (
        <div className="p-4"><Empty>כל המסמכים התקבלו 🎉</Empty></div>
      ) : (
        <table className="table">
          <thead><tr><th>לקוח</th><th>טיול</th><th>יציאה</th><th>ימים ליציאה</th><th>מסמכים חסרים</th><th></th></tr></thead>
          <tbody>
            {missing.map(({ o, miss }) => {
              const daysLeft = Math.ceil((o.departure.startDate.getTime() - now.getTime()) / 86400000);
              return (
                <tr key={o.id}>
                  <td><Link href={`/customers/${o.customerId}?tab=orders`} className="link">{o.customer.firstName} {o.customer.lastName}</Link></td>
                  <td>{o.departure.trip.internalName}</td>
                  <td>{formatDate(o.departure.startDate)}</td>
                  <td className={daysLeft <= 14 ? "font-semibold text-red-600" : ""}>{daysLeft}</td>
                  <td className="text-sm">{miss.map((k) => <Badge key={k} color="red" className="me-1">{labelOf(DOCUMENT_KINDS, k)}</Badge>)}</td>
                  <td><ActionButton action={remindDocuments} fields={{ orderId: o.id }}>שליחת תזכורת בווצאפ</ActionButton></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Card>
  );
}
