import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Field, PageHeader } from "@/components/ui";
import { ModalForm } from "@/components/client";
import { saveSequence } from "@/app/actions/marketing";

export const metadata = { title: "סדרות מסרים" };

export default async function SequencesPage() {
  await requireUser();
  const [seqs, lists] = await Promise.all([
    db.sequence.findMany({ orderBy: { createdAt: "asc" }, include: { triggerList: true, _count: { select: { steps: true } }, enrollments: { select: { status: true } } } }),
    db.list.findMany({ orderBy: { name: "asc" } }),
  ]);
  return (
    <div>
      <PageHeader
        title="סדרות מסרים אוטומטיות"
        subtitle="סדרה נשלחת אוטומטית ללקוח שמצטרף לרשימה המחוברת אליה (בכפוף להרשאות דיוור, ללא שבתות וחגים)"
        actions={
          <ModalForm trigger="+ סדרה חדשה" triggerClass="btn-primary" title="סדרת מסרים חדשה" action={saveSequence} submitText="יצירה">
            <Field label="שם"><input name="name" className="input" required /></Field>
            <Field label="תיאור"><textarea name="description" className="input" /></Field>
            <Field label="הפעלה בהצטרפות לרשימה">
              <select name="triggerListId" className="input" defaultValue=""><option value="">— ללא (רישום ידני) —</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
            </Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="stopOnListExit" defaultChecked className="size-4 accent-brand-600" /> עצירת הסדרה כשהלקוח יוצא מהרשימה</label>
          </ModalForm>
        }
      />
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>שם</th><th>טריגר</th><th>שלבים</th><th>פעילים</th><th>הושלמו</th><th>סטטוס</th></tr></thead>
          <tbody>
            {seqs.map((s) => (
              <tr key={s.id}>
                <td><Link href={`/sequences/${s.id}`} className="font-medium link">{s.name}</Link>{s.description && <div className="text-xs text-zinc-500">{s.description}</div>}</td>
                <td className="text-sm">{s.triggerList ? <Link href={`/lists/${s.triggerList.id}`} className="link">{s.triggerList.name}</Link> : "ידני"}</td>
                <td>{s._count.steps}</td>
                <td>{s.enrollments.filter((e) => e.status === "ACTIVE").length}</td>
                <td>{s.enrollments.filter((e) => e.status === "COMPLETED").length}</td>
                <td>{s.active ? <Badge color="emerald">פעילה</Badge> : <Badge>מושהית</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
