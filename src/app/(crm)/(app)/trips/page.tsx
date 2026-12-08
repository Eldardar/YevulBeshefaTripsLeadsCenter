import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { DEPARTURE_STATUSES, DESTINATIONS, EFFORT_LEVELS, TRIP_TYPES, labelOf } from "@/lib/constants";
import { formatDate } from "@/lib/time";
import { departureStats } from "@/lib/queries/trips";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ModalForm } from "@/components/client";
import { saveDeparture, saveTrip } from "@/app/actions/orders";
import { DepartureFields, TripFields, depStatusColor } from "@/components/trips";

export const metadata = { title: "טיולים ומוצרים" };

export default async function TripsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const showAll = sp.show === "all";
  const [trips, deps, interest] = await Promise.all([
    db.trip.findMany({ where: showAll ? {} : { active: true }, orderBy: [{ destination: "asc" }, { internalName: "asc" }] }),
    departureStats(showAll ? {} : { status: { in: ["OPEN", "SOLD_OUT"] } }),
    db.inquiry.findMany({ where: { closedAt: null }, select: { trips: { select: { id: true } } } }),
  ]);
  const interestCount = new Map<string, number>();
  for (const i of interest) for (const t of i.trips) interestCount.set(t.id, (interestCount.get(t.id) ?? 0) + 1);

  return (
    <div>
      <PageHeader
        title="טיולים ומוצרים"
        subtitle="כל תאריך יציאה הוא מוצר ברשימת המוצרים · מעקב מקומות פנויים וסולד אאוט"
        actions={
          <>
            <Link href={showAll ? "/trips" : "/trips?show=all"} className="btn-ghost">{showAll ? "רק פעילים" : "הצגת הכל כולל עבר"}</Link>
            {user.role === "ADMIN" && (
              <ModalForm trigger="+ טיול חדש" triggerClass="btn-primary" title="טיול חדש" action={saveTrip}>
                <TripFields />
              </ModalForm>
            )}
          </>
        }
      />
      <div className="space-y-4">
        {trips.map((t) => {
          const tDeps = deps.filter((d) => d.tripId === t.id);
          return (
            <Card
              key={t.id}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  <Link href={`/trips/${t.id}`} className="link">{t.internalName}</Link>
                  <Badge color="sky">{labelOf(DESTINATIONS, t.destination)}</Badge>
                  <Badge>{labelOf(TRIP_TYPES, t.tripType)}</Badge>
                  <Badge color="amber">מאמץ {labelOf(EFFORT_LEVELS, t.effortLevel)}</Badge>
                  {!t.active && <Badge color="red">לא פעיל</Badge>}
                </span>
              }
              actions={
                <span className="flex items-center gap-3">
                  <Link href={`/customers?interestTrip=${t.id}&active=yes`} className="text-xs link">{interestCount.get(t.id) ?? 0} מתעניינים פעילים</Link>
                  {user.role === "ADMIN" && (
                    <ModalForm trigger="+ תאריך חדש" triggerClass="btn-secondary btn-sm" title="תאריך יציאה חדש" action={saveDeparture} wide><DepartureFields tripId={t.id} /></ModalForm>
                  )}
                </span>
              }
              bodyClass="p-0"
            >
              {tDeps.length === 0 ? (
                <div className="p-4 text-sm text-zinc-500">אין תאריכים פתוחים</div>
              ) : (
                <table className="table">
                  <thead>
                    <tr><th>תאריך יציאה</th><th>מחיר</th><th>נרשמים</th><th>משתתפים / מקומות</th><th>מקומות פנויים</th><th>סטטוס</th><th></th></tr>
                  </thead>
                  <tbody>
                    {tDeps.map((d) => (
                      <tr key={d.id}>
                        <td>{formatDate(d.startDate)}{d.endDate ? ` – ${formatDate(d.endDate)}` : ""}</td>
                        <td>₪{d.price.toLocaleString("he-IL")}</td>
                        <td>{d.registrants}</td>
                        <td>
                          <div className="flex items-center gap-2">
                            <div className="h-2 w-24 overflow-hidden rounded-full bg-zinc-200"><div className="h-full bg-brand-500" style={{ width: `${Math.min(100, (d.taken / d.capacity) * 100)}%` }} /></div>
                            {d.taken}/{d.capacity}
                          </div>
                        </td>
                        <td className={d.free <= 3 ? "font-semibold text-red-600" : ""}>{d.free}</td>
                        <td><Badge color={depStatusColor(d.status)}>{labelOf(DEPARTURE_STATUSES, d.status)}</Badge></td>
                        <td>
                          <div className="flex flex-wrap items-center gap-2">
                            {user.role === "ADMIN" && d.status !== "COMPLETED" && (
                              <ModalForm trigger="עריכה" triggerClass="btn-ghost btn-sm" title="עריכת תאריך" action={saveDeparture} wide><DepartureFields tripId={t.id} dep={d} /></ModalForm>
                            )}
                            <Link href={`/orders?departure=${d.id}`} className="text-xs link">דוח נרשמים</Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

