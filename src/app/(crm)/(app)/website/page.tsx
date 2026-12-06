import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { Badge, Card, Empty, Field, PageHeader, Select } from "@/components/ui";
import { ModalForm, SubmitButton, ActionForm } from "@/components/client";
import { WebsiteNav } from "@/components/website-nav";
import { addTripToSite, createSiteTrip, saveTripOrder } from "@/app/actions/website";
import { DESTINATIONS, EFFORT_LEVELS, TRIP_TYPES } from "@/lib/constants";
import { previewToken } from "@/lib/site/preview";
import { SITE_URL, tripPath } from "@/lib/site/data";
import { textOf } from "@/lib/site/sanitize";
import { formatDate } from "@/lib/time";

export const metadata = { title: "ניהול האתר" };

export default async function WebsiteTripsPage() {
  await requireAdmin();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [onSite, offSite] = await Promise.all([
    db.trip.findMany({
      where: { slug: { not: null } },
      orderBy: [{ siteOrder: "asc" }, { createdAt: "desc" }],
      include: {
        terms: { where: { taxonomy: "trip_destination" }, select: { name: true } },
        departures: { where: { startDate: { gte: today }, showOnSite: true }, orderBy: { startDate: "asc" }, select: { startDate: true } },
      },
    }),
    db.trip.findMany({ where: { slug: null }, orderBy: { internalName: "asc" }, select: { id: true, internalName: true, active: true } }),
  ]);
  const published = onSite.filter((t) => t.published).length;

  return (
    <div>
      <PageHeader
        title="ניהול האתר"
        subtitle={`${published} טיולים מפורסמים · ${onSite.length - published} טיוטות`}
        actions={
          <>
            {offSite.length > 0 && (
              <ModalForm trigger="הוספת טיול קיים מה-CRM" title="הוספת טיול מה-CRM לאתר" action={addTripToSite} submitText="הוספה ופתיחת העורך">
                <Field label="טיול">
                  <Select name="tripId" options={offSite.map((t) => ({ key: t.id, label: t.internalName + (t.active ? "" : " (לא פעיל)") }))} />
                </Field>
                <p className="text-xs text-zinc-500">הטיול יתווסף כטיוטה (לא מפורסם). תאריכי היציאה שלו ב-CRM יופיעו בעמוד הטיול.</p>
              </ModalForm>
            )}
            <ModalForm trigger="+ טיול חדש" triggerClass="btn-primary" title="טיול חדש באתר" action={createSiteTrip} submitText="יצירה ופתיחת העורך">
              <Field label="שם הטיול *"><input name="internalName" className="input" required /></Field>
              <Field label="כתובת (slug)" hint="ריק = לפי השם"><input name="slug" className="input" placeholder="למשל: טרק-בנפאל" /></Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="יעד (CRM)"><Select name="destination" options={DESTINATIONS} /></Field>
                <Field label="סוג (CRM)"><Select name="tripType" options={TRIP_TYPES} /></Field>
                <Field label="מאמץ (CRM)"><Select name="effortLevel" options={EFFORT_LEVELS} defaultValue="03" /></Field>
              </div>
              <p className="text-xs text-zinc-500">הטיול נוצר גם ב-CRM (לניהול תאריכים והזמנות) ונשמר כטיוטה עד לפרסום.</p>
            </ModalForm>
          </>
        }
      />
      <WebsiteNav active="trips" />
      {onSite.length === 0 ? (
        <Empty>עדיין אין טיולים באתר.</Empty>
      ) : (
        <Card bodyClass="p-0">
          <ActionForm action={saveTripOrder}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 text-xs text-zinc-500">
                  <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                    <th className="w-20">סדר</th>
                    <th>טיול</th>
                    <th>יעד</th>
                    <th>יציאות קרובות</th>
                    <th>סטטוס</th>
                    <th>עודכן</th>
                    <th />
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {onSite.map((t) => (
                    <tr key={t.id} className="[&>td]:px-3 [&>td]:py-2.5 align-middle">
                      <td>
                        <input type="hidden" name="id" value={t.id} />
                        <input name={`order_${t.id}`} defaultValue={t.siteOrder} className="input w-16 py-1 text-center" dir="ltr" />
                      </td>
                      <td>
                        <div className="flex items-center gap-3">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {t.cardImage ? <img src={t.cardImage} alt="" className="size-10 rounded-md object-cover" /> : <div className="size-10 rounded-md bg-zinc-100" />}
                          <div className="min-w-0">
                            <Link href={`/website/trips/${t.id}`} className="font-medium text-zinc-900 hover:text-brand-700">
                              {textOf(t.cardTitle) || t.internalName}
                            </Link>
                            <div className="truncate text-xs text-zinc-400" dir="ltr">{decodeURIComponent(tripPath(t.slug!))}</div>
                          </div>
                        </div>
                      </td>
                      <td className="text-zinc-600">{t.terms.map((x) => x.name).join(", ") || "—"}</td>
                      <td className="text-zinc-600">
                        {t.departures.length ? (
                          <span title={t.departures.map((d) => formatDate(d.startDate)).join(" · ")}>
                            {formatDate(t.departures[0].startDate)}
                            {t.departures.length > 1 && <span className="text-zinc-400"> +{t.departures.length - 1}</span>}
                          </span>
                        ) : (
                          <span className="text-amber-600">אין</span>
                        )}
                      </td>
                      <td>{t.published ? <Badge color="emerald">מפורסם</Badge> : <Badge>טיוטה</Badge>}</td>
                      <td className="text-xs text-zinc-500">{formatDate(t.updatedAt)}</td>
                      <td>
                        <div className="flex justify-end gap-1.5">
                          <Link href={`/website/trips/${t.id}`} className="btn-secondary btn-sm">עריכה</Link>
                          <a
                            href={`${SITE_URL}${tripPath(t.slug!)}${t.published ? "" : `?preview=${previewToken(`trip:${t.slug}`)}`}`}
                            target="_blank"
                            rel="noreferrer"
                            className="btn-ghost btn-sm"
                          >
                            {t.published ? "צפייה" : "תצוגה מקדימה"}
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center gap-2 border-t border-zinc-100 px-3 py-2">
              <SubmitButton className="btn-secondary btn-sm">שמירת סדר</SubmitButton>
              <span className="text-xs text-zinc-400">מספר נמוך מופיע ראשון ברשימות האתר</span>
            </div>
          </ActionForm>
        </Card>
      )}
      {onSite.some((t) => !t.published) && <p className="mt-3 text-xs text-zinc-500">טיוטות לא מופיעות באתר. פותחים את הטיול ולוחצים &quot;פרסום באתר&quot;.</p>}
    </div>
  );
}
