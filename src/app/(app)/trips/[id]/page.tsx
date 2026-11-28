import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { DEPARTURE_STATUSES, DESTINATIONS, EFFORT_LEVELS, TRIP_TYPES, labelOf } from "@/lib/constants";
import { formatDate, toDateInput } from "@/lib/time";
import { departureStats } from "@/lib/queries/trips";
import { Badge, Card, Field, PageHeader, Select, Stat } from "@/components/ui";
import { ActionButton, ModalForm } from "@/components/client";
import { completeDepartureAction, saveDeparture, saveTrip } from "../../../actions/orders";
import { TripFields, depStatusColor } from "@/components/trips";

function DepartureFields({ tripId, dep }: { tripId: string; dep?: { id: string; startDate: Date; endDate: Date | null; capacity: number; price: number; status: string } }) {
  return (
    <>
      <input type="hidden" name="tripId" value={tripId} />
      {dep && <input type="hidden" name="id" value={dep.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="תאריך יציאה *"><input type="date" name="startDate" defaultValue={toDateInput(dep?.startDate)} className="input" required /></Field>
        <Field label="תאריך חזרה"><input type="date" name="endDate" defaultValue={toDateInput(dep?.endDate)} className="input" /></Field>
        <Field label="מספר מקומות"><input type="number" name="capacity" defaultValue={dep?.capacity ?? 20} className="input" /></Field>
        <Field label="מחיר למשתתף (₪)"><input name="price" defaultValue={dep?.price ?? 0} className="input" inputMode="numeric" /></Field>
        {dep && <Field label="סטטוס"><Select name="status" options={DEPARTURE_STATUSES.filter((s) => s.key !== "COMPLETED" && s.key !== "SOLD_OUT")} defaultValue={dep.status === "SOLD_OUT" ? "OPEN" : dep.status} /></Field>}
      </div>
    </>
  );
}

export default async function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const trip = await db.trip.findUnique({ where: { id } });
  if (!trip) notFound();
  const isAdmin = user.role === "ADMIN";
  const [deps, interested, purchased] = await Promise.all([
    departureStats({ tripId: id }),
    db.customer.count({ where: { inquiries: { some: { closedAt: null, trips: { some: { id } } } } } }),
    db.customer.count({ where: { orders: { some: { status: { not: "CANCELED" }, departure: { tripId: id } } } } }),
  ]);

  return (
    <div>
      <PageHeader
        title={trip.internalName}
        subtitle={<span className="flex gap-2"><Badge color="sky">{labelOf(DESTINATIONS, trip.destination)}</Badge><Badge>{labelOf(TRIP_TYPES, trip.tripType)}</Badge><Badge color="amber">{labelOf(EFFORT_LEVELS, trip.effortLevel)}</Badge></span>}
        actions={
          isAdmin && (
            <>
              <ModalForm trigger="עריכת טיול" title="עריכת טיול" action={saveTrip}><TripFields trip={trip} /></ModalForm>
              <ModalForm trigger="+ תאריך חדש" triggerClass="btn-primary" title="תאריך יציאה חדש (מוצר חדש)" action={saveDeparture}><DepartureFields tripId={trip.id} /></ModalForm>
            </>
          )
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="מתעניינים עם פניה פתוחה" value={interested} href={`/customers?interestTrip=${id}`} />
        <Stat label="לקוחות שרכשו" value={purchased} href={`/customers?purchasedTrip=${id}`} />
        <Stat label="תאריכים" value={deps.length} />
        <Stat label="דוח כל הנרשמים לטיול" value="📋" href={`/orders?trip=${id}`} />
      </div>
      {trip.description && <Card className="mb-4"><p className="whitespace-pre-wrap text-sm">{trip.description}</p></Card>}
      <Card title="תאריכי יציאה" bodyClass="p-0">
        <table className="table">
          <thead><tr><th>תאריך</th><th>מחיר</th><th>נרשמים</th><th>משתתפים</th><th>פנויים</th><th>סטטוס</th><th></th></tr></thead>
          <tbody>
            {deps.map((d) => (
              <tr key={d.id}>
                <td>{formatDate(d.startDate)}{d.endDate ? ` – ${formatDate(d.endDate)}` : ""}</td>
                <td>₪{d.price.toLocaleString("he-IL")}</td>
                <td>{d.registrants}</td>
                <td>{d.taken}/{d.capacity}</td>
                <td>{d.free}</td>
                <td><Badge color={depStatusColor(d.status)}>{labelOf(DEPARTURE_STATUSES, d.status)}</Badge></td>
                <td className="flex flex-wrap gap-1">
                  <Link href={`/orders?departure=${d.id}`} className="btn-ghost btn-sm">נרשמים</Link>
                  {isAdmin && d.status !== "COMPLETED" && (
                    <>
                      <ModalForm trigger="עריכה" triggerClass="btn-ghost btn-sm" title="עריכת תאריך" action={saveDeparture}><DepartureFields tripId={trip.id} dep={d} /></ModalForm>
                      {d.startDate < new Date() && d.status !== "CANCELED" && (
                        <ActionButton action={completeDepartureAction} fields={{ departureId: d.id }} confirm="לסמן את הטיול כהסתיים? כל הנרשמים יעברו לסטטוס 'חזר מטיול' ויצטרפו לרשימת המטיילים שחזרו.">סיום טיול</ActionButton>
                      )}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
