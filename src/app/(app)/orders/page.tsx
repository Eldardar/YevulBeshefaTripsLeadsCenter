import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { DOCUMENT_KINDS, ORDER_CHANNELS, ORDER_STATUSES, REQUIRED_DOCUMENTS, labelOf } from "@/lib/constants";
import { formatDate } from "@/lib/time";
import { formatPhone } from "@/lib/phone";
import { loadOrders, type OrderFilters } from "@/lib/queries/orders";
import { Badge, Empty, PageHeader, Stat } from "@/components/ui";

export const metadata = { title: "הזמנות ודוחות" };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<OrderFilters> }) {
  await requireUser();
  const f = await searchParams;
  const [orders, trips, departures] = await Promise.all([
    loadOrders(f),
    db.trip.findMany({ orderBy: { internalName: "asc" } }),
    db.departure.findMany({ where: f.trip ? { tripId: f.trip } : {}, orderBy: { startDate: "desc" }, include: { trip: true } }),
  ]);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  const total = orders.reduce((s, o) => s + o.totalAmount, 0);
  const paid = orders.reduce((s, o) => s + o.paidAmount, 0);
  const participants = orders.reduce((s, o) => s + o.participants, 0);
  const dep = f.departure ? departures.find((d) => d.id === f.departure) : null;
  const trip = f.trip ? trips.find((t) => t.id === f.trip) : dep?.trip;
  const reportTitle = dep ? `נרשמים לתאריך: ${dep.trip.internalName} · ${formatDate(dep.startDate)}` : trip ? `כל הנרשמים לטיול: ${trip.internalName}` : "דוח כל הלקוחות שנרשמו";

  return (
    <div>
      <PageHeader title="הזמנות ודוחות" subtitle={reportTitle} actions={<a href={`/api/export/orders${qs ? `?${qs}` : ""}`} className="btn-primary">ייצוא לאקסל</a>} />
      <form className="card mb-4 flex flex-wrap gap-2 p-3">
        <select name="trip" defaultValue={f.trip ?? ""} className="input w-auto">
          <option value="">כל הטיולים</option>
          {trips.map((t) => <option key={t.id} value={t.id}>{t.internalName}</option>)}
        </select>
        <select name="departure" defaultValue={f.departure ?? ""} className="input w-auto">
          <option value="">כל התאריכים</option>
          {departures.map((d) => <option key={d.id} value={d.id}>{d.trip.internalName} · {formatDate(d.startDate)}</option>)}
        </select>
        <select name="status" defaultValue={f.status ?? ""} className="input w-auto">
          <option value="">כל הסטטוסים (ללא מבוטלות)</option>
          {ORDER_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <select name="channel" defaultValue={f.channel ?? ""} className="input w-auto">
          <option value="">כל ערוצי הרכישה</option>
          {ORDER_CHANNELS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <button className="btn-secondary">הצגה</button>
        {qs && <Link href="/orders" className="btn-ghost">ניקוי</Link>}
      </form>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="הזמנות" value={orders.length} />
        <Stat label="משתתפים" value={participants} />
        <Stat label="סה״כ מחזור" value={`₪${total.toLocaleString("he-IL")}`} />
        <Stat label="יתרה לגבייה" value={`₪${(total - paid).toLocaleString("he-IL")}`} tone={total - paid > 0 ? "amber" : undefined} />
      </div>
      <div className="card overflow-x-auto">
        {orders.length === 0 ? (
          <div className="p-6"><Empty>אין הזמנות</Empty></div>
        ) : (
          <table className="table">
            <thead>
              <tr><th>#</th><th>לקוח</th><th>טלפון</th><th>מייל</th><th>טיול</th><th>תאריך</th><th>משתתפים</th><th>סכום</th><th>שולם</th><th>ערוץ</th><th>סטטוס</th><th>מסמכים חסרים</th><th>בקשות מיוחדות</th></tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const missing = REQUIRED_DOCUMENTS.filter((k) => !o.documents.some((d) => d.kind === k));
                return (
                  <tr key={o.id}>
                    <td className="text-zinc-400">{o.number}</td>
                    <td><Link href={`/customers/${o.customerId}?tab=orders`} className="link">{o.customer.firstName} {o.customer.lastName}</Link></td>
                    <td dir="ltr" className="text-right whitespace-nowrap">{formatPhone(o.customer.mobile1)}</td>
                    <td className="text-xs">{o.customer.email1}</td>
                    <td className="text-xs">{o.departure.trip.internalName}</td>
                    <td className="whitespace-nowrap">{formatDate(o.departure.startDate)}</td>
                    <td>{o.participants}</td>
                    <td>₪{o.totalAmount.toLocaleString("he-IL")}</td>
                    <td className={o.paidAmount < o.totalAmount ? "text-amber-700" : ""}>₪{o.paidAmount.toLocaleString("he-IL")}</td>
                    <td className="text-xs whitespace-nowrap">{labelOf(ORDER_CHANNELS, o.channel)}</td>
                    <td><Badge color={o.status === "CANCELED" ? "red" : o.status === "COMPLETED" ? "violet" : o.status === "PENDING" ? "amber" : "emerald"}>{labelOf(ORDER_STATUSES, o.status)}</Badge></td>
                    <td className="text-xs text-red-600">{o.status === "CANCELED" ? "" : missing.map((k) => labelOf(DOCUMENT_KINDS, k)).join(", ")}</td>
                    <td className="max-w-48 text-xs">{o.specialRequests}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
