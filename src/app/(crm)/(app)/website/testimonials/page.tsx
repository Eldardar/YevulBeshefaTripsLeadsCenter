import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { ActionButton, ModalForm } from "@/components/client";
import { WebsiteNav } from "@/components/website-nav";
import { ImageInput, RichInput } from "@/components/website-admin";
import { deleteTestimonial, saveTestimonial } from "@/app/actions/website";
import { textOf } from "@/lib/site/sanitize";

export const metadata = { title: "המלצות" };

type T = Awaited<ReturnType<typeof load>>["items"][number];
type TripOpt = { id: string; name: string };

const load = async () => {
  const [items, trips] = await Promise.all([
    db.testimonial.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }], include: { trip: { select: { cardTitle: true, internalName: true } } } }),
    db.trip.findMany({ where: { slug: { not: null } }, orderBy: { siteOrder: "asc" }, select: { id: true, cardTitle: true, internalName: true } }),
  ]);
  return { items, trips: trips.map((t) => ({ id: t.id, name: textOf(t.cardTitle) || t.internalName })) };
};

function Fields({ t, trips }: { t?: T; trips: TripOpt[] }) {
  return (
    <>
      {t && <input type="hidden" name="id" value={t.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="שם הממליץ/ה *"><input name="name" defaultValue={t?.name} className="input" required /></Field>
        <Field label="טיול">
          <select name="tripId" defaultValue={t?.tripId ?? ""} className="input">
            <option value="">—</option>
            {trips.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Field>
      </div>
      <Field label="ציטוט קצר (לסליידר)"><input name="quote" defaultValue={t?.quote ?? ""} className="input" /></Field>
      <div>
        <span className="label">ההמלצה המלאה</span>
        <RichInput name="content" defaultValue={t?.content} />
      </div>
      <div>
        <span className="label">תמונה</span>
        <ImageInput name="image" defaultValue={t?.image} />
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked={t?.published ?? true} className="size-4 accent-brand-600" /> מפורסם</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="showOnHome" defaultChecked={t?.showOnHome ?? false} className="size-4 accent-brand-600" /> בדף הבית</label>
        <label className="flex items-center gap-2 text-sm">סדר <input name="sortOrder" defaultValue={t?.sortOrder ?? 0} className="input w-16 py-1" dir="ltr" /></label>
      </div>
    </>
  );
}

export default async function TestimonialsAdmin() {
  await requireAdmin();
  const { items, trips } = await load();
  return (
    <div>
      <PageHeader
        title="המלצות"
        subtitle="עמוד 'ממליצים עלינו' והסליידר 'מטיילים מספרים' בדף הבית"
        actions={
          <ModalForm trigger="+ המלצה חדשה" triggerClass="btn-primary" title="המלצה חדשה" action={saveTestimonial} wide>
            <Fields trips={trips} />
          </ModalForm>
        }
      />
      <WebsiteNav active="testimonials" />
      {items.length === 0 ? (
        <Empty>אין עדיין המלצות.</Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((t) => (
            <Card key={t.id}>
              <div className="flex gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {t.image && <img src={t.image} alt="" className="size-14 rounded-lg object-cover" />}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold">{t.name}</span>
                    {!t.published && <Badge>טיוטה</Badge>}
                    {t.showOnHome && <Badge color="brand">דף הבית</Badge>}
                  </div>
                  {t.trip && <div className="text-xs text-zinc-500">{textOf(t.trip.cardTitle) || t.trip.internalName}</div>}
                  <p className="mt-1 line-clamp-3 text-sm text-zinc-600">{t.quote || textOf(t.content)}</p>
                </div>
              </div>
              <div className="mt-3 flex justify-end gap-1.5">
                <ModalForm trigger="עריכה" triggerClass="btn-secondary btn-sm" title={`עריכת המלצה – ${t.name}`} action={saveTestimonial} wide>
                  <Fields t={t} trips={trips} />
                </ModalForm>
                <ActionButton action={deleteTestimonial} fields={{ id: t.id }} className="btn-ghost btn-sm text-red-600" confirm="למחוק את ההמלצה?">
                  מחיקה
                </ActionButton>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
