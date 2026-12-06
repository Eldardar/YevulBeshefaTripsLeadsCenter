import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { Badge, Card, Empty, PageHeader, TabLinks } from "@/components/ui";
import { WebsiteNav } from "@/components/website-nav";
import { PAGE_KINDS, PAGE_TEMPLATES } from "@/lib/site/types";
import { pagePath, SITE_URL } from "@/lib/site/data";
import { previewToken } from "@/lib/site/preview";
import { formatDate } from "@/lib/time";

export const metadata = { title: "עמודים וכתבות" };

export default async function WebsitePagesPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  await requireAdmin();
  const qKind = (await searchParams).kind;
  const kind = PAGE_KINDS.find((k) => k.key === qKind)?.key ?? "PAGE";
  const [pages, counts] = await Promise.all([
    db.sitePage.findMany({ where: { kind }, orderBy: kind === "POST" ? { publishedAt: "desc" } : { title: "asc" } }),
    db.sitePage.groupBy({ by: ["kind"], _count: true }),
  ]);
  const count = (k: string) => counts.find((c) => c.kind === k)?._count ?? 0;
  const kindLabel = PAGE_KINDS.find((k) => k.key === kind)!.label;

  return (
    <div>
      <PageHeader
        title="עמודים וכתבות"
        actions={<Link href={`/website/pages/new?kind=${kind}`} className="btn-primary">+ הוספת {kindLabel}</Link>}
      />
      <WebsiteNav active="pages" />
      <div className="mb-4">
        <TabLinks active={kind} tabs={PAGE_KINDS.map((k) => ({ key: k.key, label: `${k.plural} (${count(k.key)})`, href: `/website/pages?kind=${k.key}` }))} />
      </div>
      {pages.length === 0 ? (
        <Empty>אין עדיין פריטים מסוג זה.</Empty>
      ) : (
        <Card bodyClass="p-0">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500">
              <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                <th>כותרת</th>
                <th>כתובת</th>
                <th>תבנית</th>
                <th>סטטוס</th>
                <th>{kind === "POST" ? "תאריך" : "עודכן"}</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {pages.map((p) => {
                const path = p.template === "HOME" ? "/" : pagePath(p.kind, p.slug);
                return (
                  <tr key={p.id} className="[&>td]:px-3 [&>td]:py-2.5">
                    <td>
                      <Link href={`/website/pages/${p.id}`} className="font-medium hover:text-brand-700">{p.title}</Link>
                    </td>
                    <td className="text-xs text-zinc-500" dir="ltr">{path}</td>
                    <td className="text-zinc-600">{PAGE_TEMPLATES.find((t) => t.key === p.template)?.label}</td>
                    <td>{p.published ? <Badge color="emerald">מפורסם</Badge> : <Badge>טיוטה</Badge>}</td>
                    <td className="text-xs text-zinc-500">{formatDate(kind === "POST" ? p.publishedAt : p.updatedAt)}</td>
                    <td>
                      <div className="flex justify-end gap-1.5">
                        <Link href={`/website/pages/${p.id}`} className="btn-secondary btn-sm">עריכה</Link>
                        <a href={`${SITE_URL}${path}${p.published ? "" : `?preview=${previewToken(`page:${p.id}`)}`}`} target="_blank" rel="noreferrer" className="btn-ghost btn-sm">
                          צפייה
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
