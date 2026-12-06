import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { Card, Field, PageHeader } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/client";
import { WebsiteNav } from "@/components/website-nav";
import { ImageInput, RichInput } from "@/components/website-admin";
import { PageDataFields } from "@/components/website-editors";
import { deletePage, savePage } from "@/app/actions/website";
import { bannerData, homeData, PAGE_KINDS, PAGE_TEMPLATES } from "@/lib/site/types";
import { pagePath, SITE_URL } from "@/lib/site/data";
import { previewToken } from "@/lib/site/preview";
import { textOf } from "@/lib/site/sanitize";

export const metadata = { title: "עריכת עמוד" };

const toLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default async function WebsitePageEditor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ kind?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const isNew = id === "new";
  const page = isNew ? null : await db.sitePage.findUnique({ where: { id } });
  if (!isNew && !page) notFound();
  const qKind = (await searchParams).kind;
  const kind = page?.kind ?? PAGE_KINDS.find((k) => k.key === qKind)?.key ?? "PAGE";
  const template = page?.template ?? (kind === "THANKYOU" ? "THANKYOU" : "DEFAULT");
  const trips = await db.trip.findMany({ where: { slug: { not: null } }, orderBy: { siteOrder: "asc" }, select: { slug: true, cardTitle: true, internalName: true } });
  const tripOpts = trips.map((t) => ({ slug: t.slug!, name: textOf(t.cardTitle) || t.internalName }));
  const path = page ? (page.template === "HOME" ? "/" : pagePath(page.kind, page.slug)) : null;
  const viewUrl = page && path ? `${SITE_URL}${path}${page.published ? "" : `?preview=${previewToken(`page:${page.id}`)}`}` : null;
  const kindDef = PAGE_KINDS.find((k) => k.key === kind) ?? PAGE_KINDS[0];

  return (
    <div>
      <PageHeader
        title={page ? page.title : `הוספת ${kindDef.label}`}
        subtitle={
          <>
            <Link href={`/website/pages?kind=${kind}`} className="hover:underline">{kindDef.plural}</Link>
            {path && (
              <>
                {" · "}
                <span dir="ltr">{path}</span>
              </>
            )}
          </>
        }
        actions={
          page && (
            <>
              {viewUrl && (
                <a href={viewUrl} target="_blank" rel="noreferrer" className="btn-ghost">
                  {page.published ? "צפייה באתר ↗" : "תצוגה מקדימה ↗"}
                </a>
              )}
              {page.template !== "HOME" && (
                <ActionButton action={deletePage} fields={{ id: page.id }} className="btn-ghost text-red-600" confirm={`למחוק את "${page.title}"? לא ניתן לשחזר.`}>
                  מחיקה
                </ActionButton>
              )}
            </>
          )
        }
      />
      <WebsiteNav active="pages" />

      <ActionForm action={savePage} showSuccess className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        {page && <input type="hidden" name="id" value={page.id} />}
        <input type="hidden" name="kind" value={kind} />
        <div className="space-y-4">
          <Card>
            <div className="space-y-4">
              <Field label="כותרת *">
                <input name="title" defaultValue={page?.title} className="input text-base font-medium" required />
              </Field>
              {template !== "HOME" && (
                <Field label="כתובת (slug)" hint={kind === "LANDING" ? "הכתובת תהיה /landing-page/{slug}/" : "הכתובת תהיה /{slug}/ · ריק = לפי הכותרת"}>
                  <input name="slug" defaultValue={page?.slug} className="input" />
                </Field>
              )}
              {["DEFAULT", "THANKYOU"].includes(template) || kind === "LANDING" ? (
                <div>
                  <span className="label">תוכן</span>
                  <RichInput name="body" defaultValue={page?.body} />
                </div>
              ) : (
                <input type="hidden" name="body" value={page?.body ?? ""} />
              )}
              {kind === "POST" && (
                <Field label="תקציר (מופיע ברשימת הכתבות)">
                  <textarea name="excerpt" defaultValue={page?.excerpt ?? ""} className="input min-h-16" />
                </Field>
              )}
            </div>
          </Card>
          {["HOME", "SCHEDULE"].includes(template) || kind === "LANDING" ? (
            <PageDataFields template={template} initial={template === "HOME" ? homeData(page?.data) : bannerData(page?.data)} trips={tripOpts} />
          ) : (
            <input type="hidden" name="data" value="{}" />
          )}
          <Card title="SEO ושיתוף">
            <div className="space-y-4">
              <Field label="כותרת לגוגל" hint="ריק = כותרת העמוד">
                <input name="seoTitle" defaultValue={page?.seoTitle ?? ""} className="input" />
              </Field>
              <Field label="תיאור לגוגל">
                <textarea name="seoDescription" defaultValue={page?.seoDescription ?? ""} className="input min-h-16" />
              </Field>
              <div>
                <span className="label">תמונת שיתוף (OG)</span>
                <ImageInput name="ogImage" defaultValue={page?.ogImage} />
              </div>
            </div>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="פרסום">
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="published" defaultChecked={page?.published ?? false} className="size-4 accent-brand-600" /> מפורסם באתר
              </label>
              <Field label="תבנית">
                <select name="template" defaultValue={template} className="input">
                  {PAGE_TEMPLATES.map((t) => (
                    <option key={t.key} value={t.key}>{t.label}</option>
                  ))}
                </select>
              </Field>
              {kind === "POST" && (
                <Field label="תאריך פרסום">
                  <input type="datetime-local" name="publishedAt" defaultValue={toLocalInput(page?.publishedAt ?? new Date())} className="input" />
                </Field>
              )}
              <SubmitButton className="btn-primary w-full">{page ? "שמירה" : "יצירה"}</SubmitButton>
              {template !== (page?.template ?? template) && <p className="text-xs text-zinc-500">שינוי תבנית יחול לאחר שמירה</p>}
            </div>
          </Card>
          <Card title={kind === "POST" ? "תמונה ראשית" : "תמונה"}>
            <ImageInput name="image" defaultValue={page?.image} />
          </Card>
        </div>
      </ActionForm>
    </div>
  );
}
