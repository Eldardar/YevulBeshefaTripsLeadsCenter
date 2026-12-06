import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { Card, Empty, Field, PageHeader, TabLinks } from "@/components/ui";
import { ActionButton, ModalForm } from "@/components/client";
import { WebsiteNav } from "@/components/website-nav";
import { ImageInput, RichInput } from "@/components/website-admin";
import { deleteTerm, saveTerm } from "@/app/actions/website";
import { SITE_URL, termPath } from "@/lib/site/data";
import { isTaxonomy, TAXONOMIES } from "@/lib/site/types";

export const metadata = { title: "קטגוריות" };

type Term = { id: string; taxonomy: string; slug: string; name: string; sortOrder: number; image: string | null; description: string | null; seoTitle: string | null; seoDescription: string | null };

function Fields({ taxonomy, t }: { taxonomy: string; t?: Term }) {
  return (
    <>
      <input type="hidden" name="taxonomy" value={taxonomy} />
      {t && <input type="hidden" name="id" value={t.id} />}
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_5rem]">
        <Field label="שם *"><input name="name" defaultValue={t?.name} className="input" required /></Field>
        <Field label="כתובת (slug)"><input name="slug" defaultValue={t?.slug} className="input" placeholder="ריק = לפי השם" /></Field>
        <Field label="סדר"><input name="sortOrder" defaultValue={t?.sortOrder ?? 0} className="input" dir="ltr" /></Field>
      </div>
      <div>
        <span className="label">תיאור (מופיע בראש עמוד הקטגוריה)</span>
        <RichInput name="description" defaultValue={t?.description} small />
      </div>
      <div>
        <span className="label">תמונת באנר</span>
        <ImageInput name="image" defaultValue={t?.image} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="כותרת לגוגל"><input name="seoTitle" defaultValue={t?.seoTitle ?? ""} className="input" /></Field>
        <Field label="תיאור לגוגל"><input name="seoDescription" defaultValue={t?.seoDescription ?? ""} className="input" /></Field>
      </div>
    </>
  );
}

export default async function TermsAdmin({ searchParams }: { searchParams: Promise<{ tax?: string }> }) {
  await requireAdmin();
  const q = (await searchParams).tax ?? "";
  const tax = isTaxonomy(q) ? q : "trip_destination";
  const def = TAXONOMIES.find((t) => t.key === tax)!;
  const [terms, counts] = await Promise.all([
    db.siteTerm.findMany({ where: { taxonomy: tax }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { trips: true } } } }),
    db.siteTerm.groupBy({ by: ["taxonomy"], _count: true }),
  ]);
  return (
    <div>
      <PageHeader
        title="קטגוריות"
        subtitle="יעדים, סוגי טיול, דרגות מאמץ, עונות, מדריכים וסוגי לינה – לחיפוש, לסינון ולעמודי הקטגוריה"
        actions={
          <ModalForm trigger={`+ ${def.label}`} triggerClass="btn-primary" title={`${def.label} חדש`} action={saveTerm} wide>
            <Fields taxonomy={tax} />
          </ModalForm>
        }
      />
      <WebsiteNav active="terms" />
      <div className="mb-4">
        <TabLinks
          active={tax}
          tabs={TAXONOMIES.map((t) => ({ key: t.key, label: `${t.plural} (${counts.find((c) => c.taxonomy === t.key)?._count ?? 0})`, href: `/website/terms?tax=${t.key}` }))}
        />
      </div>
      {terms.length === 0 ? (
        <Empty>אין ערכים.</Empty>
      ) : (
        <Card bodyClass="p-0">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500">
              <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                <th className="w-14">סדר</th>
                <th>שם</th>
                <th>כתובת</th>
                <th>טיולים</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {terms.map((t) => (
                <tr key={t.id} className="[&>td]:px-3 [&>td]:py-2">
                  <td className="text-zinc-400">{t.sortOrder}</td>
                  <td className="font-medium">{t.name}</td>
                  <td className="text-xs text-zinc-500" dir="ltr">
                    <a href={`${SITE_URL}${termPath(t.taxonomy, t.slug)}`} target="_blank" rel="noreferrer" className="hover:underline">{termPath(t.taxonomy, t.slug)}</a>
                  </td>
                  <td className="text-zinc-600">{t._count.trips}</td>
                  <td>
                    <div className="flex justify-end gap-1.5">
                      <ModalForm trigger="עריכה" triggerClass="btn-secondary btn-sm" title={`עריכה – ${t.name}`} action={saveTerm} wide>
                        <Fields taxonomy={tax} t={t} />
                      </ModalForm>
                      <ActionButton
                        action={deleteTerm}
                        fields={{ id: t.id }}
                        className="btn-ghost btn-sm text-red-600"
                        confirm={t._count.trips ? `"${t.name}" משויך ל-${t._count.trips} טיולים. למחוק בכל זאת? השיוך יוסר מהטיולים.` : `למחוק את "${t.name}"?`}
                      >
                        מחיקה
                      </ActionButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
