import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { Card, Empty, PageHeader } from "@/components/ui";
import { ActionButton, ActionForm, CopyButton, SubmitButton } from "@/components/client";
import { WebsiteNav } from "@/components/website-nav";
import { MediaUploader } from "@/components/website-admin";
import { deleteMedia, updateMedia } from "@/app/actions/website";

export const metadata = { title: "מדיה" };

const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.round(n / 1024)}KB`);

export default async function MediaAdmin() {
  await requireAdmin();
  const items = await db.siteMedia.findMany({ select: { id: true, fileName: true, mimeType: true, size: true, alt: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 500 });
  return (
    <div>
      <PageHeader title="ספריית מדיה" subtitle={`${items.length} תמונות`} />
      <WebsiteNav active="media" />
      <div className="mb-5">
        <MediaUploader />
      </div>
      {items.length === 0 ? (
        <Empty>אין עדיין תמונות.</Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
          {items.map((m) => {
            const url = `/media/${m.id}/${encodeURIComponent(m.fileName)}`;
            return (
              <Card key={m.id} bodyClass="p-0">
                <a href={url} target="_blank" rel="noreferrer" className="block aspect-[4/3] overflow-hidden rounded-t-xl bg-zinc-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={m.alt ?? ""} className="size-full object-cover" loading="lazy" />
                </a>
                <div className="space-y-2 p-3">
                  <div className="truncate text-xs text-zinc-500" title={m.fileName}>
                    {m.fileName} · {kb(m.size)}
                  </div>
                  <ActionForm action={updateMedia} className="flex gap-1">
                    <input type="hidden" name="id" value={m.id} />
                    <input name="alt" defaultValue={m.alt ?? ""} placeholder="טקסט חלופי" className="input py-1 text-xs" />
                    <SubmitButton className="btn-ghost btn-sm">✓</SubmitButton>
                  </ActionForm>
                  <div className="flex justify-between">
                    <CopyButton text={url} label="העתקת כתובת" />
                    <ActionButton action={deleteMedia} fields={{ id: m.id }} className="btn-ghost btn-sm text-red-600" confirm="למחוק את התמונה? עמודים שמשתמשים בה יציגו תמונה שבורה.">
                      מחיקה
                    </ActionButton>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
