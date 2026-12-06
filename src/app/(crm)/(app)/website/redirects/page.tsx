import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { Card, Empty, PageHeader } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/client";
import { WebsiteNav } from "@/components/website-nav";
import { deleteRedirect, saveRedirect } from "@/app/actions/website";

export const metadata = { title: "הפניות" };

export default async function RedirectsAdmin() {
  await requireAdmin();
  const rows = await db.siteRedirect.findMany({ orderBy: { createdAt: "desc" } });
  return (
    <div>
      <PageHeader title="הפניות 301" subtitle="כתובות ישנות שמפנות לכתובת חדשה – שומר על הדירוג בגוגל כשמשנים כתובת של עמוד" />
      <WebsiteNav active="redirects" />
      <Card className="mb-4">
        <ActionForm action={saveRedirect} resetOnSuccess className="flex flex-wrap items-end gap-2">
          <label className="block min-w-60 flex-1">
            <span className="label">מכתובת</span>
            <input name="from" className="input" dir="ltr" placeholder="/old-page/" required />
          </label>
          <label className="block min-w-60 flex-1">
            <span className="label">לכתובת</span>
            <input name="to" className="input" dir="ltr" placeholder="/trip/new-slug/" required />
          </label>
          <SubmitButton>הוספה</SubmitButton>
        </ActionForm>
      </Card>
      {rows.length === 0 ? (
        <Empty>אין הפניות.</Empty>
      ) : (
        <Card bodyClass="p-0">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-zinc-100">
              {rows.map((r) => (
                <tr key={r.id} className="[&>td]:px-3 [&>td]:py-2">
                  <td dir="ltr" className="text-start">{r.from}</td>
                  <td className="w-8 text-center text-zinc-400">←</td>
                  <td dir="ltr" className="text-start">{r.to}</td>
                  <td className="text-end">
                    <ActionButton action={deleteRedirect} fields={{ id: r.id }} className="btn-ghost btn-sm text-red-600">מחיקה</ActionButton>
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
