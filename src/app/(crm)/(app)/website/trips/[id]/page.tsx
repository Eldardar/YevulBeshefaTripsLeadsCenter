import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/client";
import { WebsiteNav } from "@/components/website-nav";
import { TripEditor } from "@/components/website-editors";
import { duplicateSiteTrip, removeTripFromSite, saveDepartureSite, saveTripSite, setTripPublished } from "@/app/actions/website";
import { SITE_URL, tripPath } from "@/lib/site/data";
import { previewToken } from "@/lib/site/preview";
import { textOf } from "@/lib/site/sanitize";
import { TAXONOMIES, tripContent } from "@/lib/site/types";
import { DEPARTURE_STATUSES, labelOf } from "@/lib/constants";
import { formatDate } from "@/lib/time";

export const metadata = { title: "עריכת טיול באתר" };

export default async function WebsiteTripPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [trip, terms, others] = await Promise.all([
    db.trip.findUnique({
      where: { id },
      include: {
        terms: { select: { id: true } },
        departures: { where: { startDate: { gte: today } }, orderBy: { startDate: "asc" } },
      },
    }),
    db.siteTerm.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, taxonomy: true } }),
    db.trip.findMany({ where: { slug: { not: null }, id: { not: id } }, orderBy: { siteOrder: "asc" }, select: { slug: true, cardTitle: true, internalName: true, published: true } }),
  ]);
  if (!trip) notFound();
  if (!trip.slug) {
    return (
      <div>
        <PageHeader title={trip.internalName} subtitle="הטיול לא נמצא באתר" />
        <Link href="/website" className="btn-secondary">חזרה לרשימת הטיולים באתר</Link>
      </div>
    );
  }

  const initial = {
    slug: trip.slug,
    siteOrder: trip.siteOrder,
    cardTitle: trip.cardTitle ?? "",
    cardText: trip.cardText ?? "",
    cardImage: trip.cardImage ?? "",
    days: trip.days,
    seoTitle: trip.seoTitle ?? "",
    seoDescription: trip.seoDescription ?? "",
    ogImage: trip.ogImage ?? "",
    termIds: trip.terms.map((t) => t.id),
    content: tripContent(trip.content),
  };
  const termGroups = TAXONOMIES.map((t) => ({ key: t.key, label: t.label, terms: terms.filter((x) => x.taxonomy === t.key) }));
  const tripOpts = others.map((o) => ({ slug: o.slug!, name: (textOf(o.cardTitle) || o.internalName) + (o.published ? "" : " (טיוטה)") }));
  const viewUrl = `${SITE_URL}${tripPath(trip.slug)}${trip.published ? "" : `?preview=${previewToken(`trip:${trip.slug}`)}`}`;
  const name = textOf(trip.cardTitle) || trip.internalName;

  return (
    <div>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            {name}
            {trip.published ? <Badge color="emerald">מפורסם</Badge> : <Badge>טיוטה</Badge>}
          </span>
        }
        subtitle={
          <>
            <Link href="/website" className="hover:underline">טיולים באתר</Link> ·{" "}
            <Link href={`/trips/${trip.id}`} className="hover:underline">כרטיס הטיול ב-CRM</Link> ·{" "}
            <span dir="ltr">{decodeURIComponent(tripPath(trip.slug))}</span>
          </>
        }
        actions={
          <>
            <a href={viewUrl} target="_blank" rel="noreferrer" className="btn-ghost">
              {trip.published ? "צפייה באתר ↗" : "תצוגה מקדימה ↗"}
            </a>
            <ActionButton action={duplicateSiteTrip} fields={{ id: trip.id }} className="btn-ghost">
              שכפול
            </ActionButton>
            <ActionButton
              action={removeTripFromSite}
              fields={{ id: trip.id }}
              className="btn-ghost text-red-600"
              confirm="להסיר את הטיול מהאתר? הטיול, תאריכי היציאה וההזמנות נשארים ב-CRM, אך התוכן והכתובת באתר יימחקו מהאתר."
            >
              הסרה מהאתר
            </ActionButton>
            <ActionButton
              action={setTripPublished}
              fields={{ id: trip.id, published: trip.published ? "false" : "true" }}
              className={trip.published ? "btn-secondary" : "btn-primary"}
            >
              {trip.published ? "הסתרה מהאתר" : "פרסום באתר"}
            </ActionButton>
          </>
        }
      />
      <WebsiteNav active="trips" />

      <TripEditor action={saveTripSite} id={trip.id} initial={initial} termGroups={termGroups} trips={tripOpts} />

      <Card
        className="mt-6"
        title="תאריכי יציאה בעמוד הטיול"
        actions={<Link href={`/trips/${trip.id}`} className="btn-ghost btn-sm">הוספת תאריך / מחיר ב-CRM</Link>}
        bodyClass="p-0"
      >
        {trip.departures.length === 0 ? (
          <p className="p-4 text-sm text-zinc-500">אין תאריכי יציאה עתידיים. תאריכים ומחירים מנוהלים בכרטיס הטיול ב-CRM.</p>
        ) : (
          <div className="divide-y divide-zinc-100">
            {trip.departures.map((d) => (
              <ActionForm key={d.id} action={saveDepartureSite} className="grid items-end gap-2 px-4 py-3 md:grid-cols-4 xl:grid-cols-[9rem_1fr_1fr_6rem_4.5rem_1fr_1fr_auto]">
                <input type="hidden" name="id" value={d.id} />
                <div className="text-sm">
                  <div className="font-medium">{formatDate(d.startDate)}</div>
                  <div className="text-xs text-zinc-500">
                    {d.price ? `${d.currency}${d.price.toLocaleString("he-IL")}` : "ללא מחיר"} · {labelOf(DEPARTURE_STATUSES, d.status)}
                  </div>
                  <label className="mt-1 flex items-center gap-1.5 text-xs">
                    <input type="checkbox" name="showOnSite" defaultChecked={d.showOnSite} className="accent-brand-600" /> מוצג באתר
                  </label>
                </div>
                <label className="block text-xs">
                  <span className="label">מדריך</span>
                  <input name="guideName" defaultValue={d.guideName ?? ""} className="input py-1.5" />
                </label>
                <label className="block text-xs">
                  <span className="label">הערה ליד המדריך</span>
                  <input name="guideNote" defaultValue={d.guideNote ?? ""} className="input py-1.5" />
                </label>
                <label className="block text-xs">
                  <span className="label">תוספת יחיד</span>
                  <input name="singleSupplement" defaultValue={d.singleSupplement ?? ""} className="input py-1.5" dir="ltr" />
                </label>
                <label className="block text-xs">
                  <span className="label">מטבע</span>
                  <select name="currency" defaultValue={d.currency} className="input py-1.5">
                    <option>₪</option>
                    <option>$</option>
                    <option>€</option>
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="label">סטטוס באתר</span>
                  <input name="siteStatus" defaultValue={d.siteStatus ?? ""} className="input py-1.5" placeholder="ריק = לפי הסטטוס ב-CRM" />
                </label>
                <label className="block text-xs">
                  <span className="label">קישור הרשמה</span>
                  <input name="registerUrl" defaultValue={d.registerUrl ?? ""} className="input py-1.5" dir="ltr" placeholder="ריק = טופס ההרשמה" />
                </label>
                <SubmitButton className="btn-secondary btn-sm">שמירה</SubmitButton>
              </ActionForm>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
