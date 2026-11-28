import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/time";
import { formatPhone } from "@/lib/phone";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { ActionButton, ActionForm, ModalForm, SubmitButton } from "@/components/client";
import { addMemberToList, deleteList, removeMember, updateList } from "../../../actions/marketing";

export default async function ListPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const list = await db.list.findUnique({
    where: { id },
    include: { members: { include: { customer: true }, orderBy: { addedAt: "desc" } }, sequences: true },
  });
  if (!list) notFound();
  return (
    <div>
      <PageHeader
        title={list.name}
        subtitle={<>{list.members.length} חברים {list.autoKey && <Badge color="violet">רשימה אוטומטית</Badge>}</>}
        actions={
          <>
            <a href={`/api/export/customers?list=${id}`} className="btn-secondary">ייצוא לאקסל</a>
            <Link href={`/customers?list=${id}`} className="btn-secondary">פתיחה בחיפוש לקוחות</Link>
            {!list.autoKey && (
              <ModalForm trigger="עריכה" title="עריכת רשימה" action={updateList}>
                <input type="hidden" name="id" value={id} />
                <Field label="שם"><input name="name" defaultValue={list.name} className="input" /></Field>
                <Field label="תיאור"><textarea name="description" defaultValue={list.description ?? ""} className="input" /></Field>
              </ModalForm>
            )}
            {!list.autoKey && user.role === "ADMIN" && <ActionButton action={deleteList} fields={{ id }} className="btn-ghost text-red-600" confirm="למחוק את הרשימה?">מחיקה</ActionButton>}
          </>
        }
      />
      {list.sequences.length > 0 && (
        <div className="mb-4 rounded-lg bg-violet-50 px-4 py-2 text-sm text-violet-900 ring-1 ring-violet-200">
          לקוח שמצטרף לרשימה נרשם אוטומטית לסדרות: {list.sequences.map((s) => <Link key={s.id} href={`/sequences/${s.id}`} className="font-medium underline me-2">{s.name}</Link>)}
        </div>
      )}
      <Card className="mb-4">
        <ActionForm action={addMemberToList} className="flex flex-wrap gap-2" resetOnSuccess showSuccess>
          <input type="hidden" name="listId" value={id} />
          <input name="target" className="input max-w-sm" placeholder="מספר לקוח, טלפון או מייל" />
          <SubmitButton className="btn-secondary">הוספה לרשימה</SubmitButton>
        </ActionForm>
      </Card>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>#</th><th>שם</th><th>טלפון</th><th>מייל</th><th>הרשאות דיוור</th><th>נוסף</th><th></th></tr></thead>
          <tbody>
            {list.members.map((m) => (
              <tr key={m.id}>
                <td className="text-zinc-400">{m.customer.number}</td>
                <td><Link href={`/customers/${m.customerId}`} className="link">{m.customer.firstName} {m.customer.lastName}</Link></td>
                <td dir="ltr" className="text-right">{formatPhone(m.customer.mobile1)}</td>
                <td className="text-xs">{m.customer.email1}</td>
                <td className="space-x-1 space-x-reverse text-xs">
                  {m.customer.blocked ? <Badge color="red">חסום</Badge> : <>
                    {m.customer.consentWhatsapp && <Badge color="emerald">ווצאפ</Badge>}
                    {m.customer.consentSms && <Badge color="emerald">SMS</Badge>}
                    {m.customer.consentEmail && <Badge color="emerald">מייל</Badge>}
                  </>}
                </td>
                <td className="text-xs text-zinc-500">{formatDate(m.addedAt)}</td>
                <td><ActionButton action={removeMember} fields={{ listId: id, customerId: m.customerId }} className="btn-ghost btn-sm">הסרה</ActionButton></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
