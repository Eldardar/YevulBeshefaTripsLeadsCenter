import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Field, PageHeader } from "@/components/ui";
import { ModalForm } from "@/components/client";
import { createList } from "@/app/actions/marketing";

export const metadata = { title: "רשימות" };

export default async function ListsPage() {
  await requireUser();
  const lists = await db.list.findMany({
    orderBy: [{ autoKey: { sort: "asc", nulls: "first" } }, { name: "asc" }],
    include: { _count: { select: { members: true } }, sequences: true },
  });
  return (
    <div>
      <PageHeader
        title="רשימות"
        subtitle="רשימות ידניות ורשימות אוטומטיות (מתעניינים / נרשמים / מטיילים / חזרו מטיול). הוספה לרשימה מפעילה את סדרות המסרים המחוברות אליה."
        actions={
          <ModalForm trigger="+ רשימה חדשה" triggerClass="btn-primary" title="רשימה חדשה" action={createList} submitText="יצירה">
            <Field label="שם הרשימה"><input name="name" className="input" required /></Field>
            <Field label="תיאור"><textarea name="description" className="input" /></Field>
          </ModalForm>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <span className="text-zinc-500">רשימות דינמיות:</span>
        <Link className="link" href="/customers">כל הלידים</Link>·
        <Link className="link" href="/customers?sorted=no">לידים לא ממוינים</Link>·
        <Link className="link" href="/customers?stage=PROCESS">לידים בפולואפ לקראת סגירה</Link>·
        <Link className="link" href="/customers?consent=BLOCKED">חסומים</Link>
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>שם</th><th>סוג</th><th>חברים</th><th>סדרות מסרים מחוברות</th></tr></thead>
          <tbody>
            {lists.map((l) => (
              <tr key={l.id}>
                <td><Link href={`/lists/${l.id}`} className="font-medium link">{l.name}</Link>{l.description && <div className="text-xs text-zinc-500">{l.description}</div>}</td>
                <td>{l.autoKey ? <Badge color="violet">אוטומטית</Badge> : <Badge>ידנית</Badge>}</td>
                <td>{l._count.members}</td>
                <td className="text-xs">{l.sequences.map((s) => <Link key={s.id} href={`/sequences/${s.id}`} className="link me-2">{s.name}</Link>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
