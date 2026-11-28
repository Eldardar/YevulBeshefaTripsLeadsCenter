import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CHANNELS, labelOf } from "@/lib/constants";
import { formatDateTime } from "@/lib/time";
import { Badge, Card, Field, PageHeader, Select } from "@/components/ui";
import { ActionButton, ActionForm, ModalForm, SubmitButton } from "@/components/client";
import { deleteStep, enrollListMembers, moveStep, saveSequence, saveStep, stopEnrollment } from "../../../actions/marketing";

function delayText(min: number, hour: number | null) {
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  const parts = [d && `${d} ימים`, h && `${h} שעות`, m && `${m} דקות`].filter(Boolean);
  return `${parts.length ? `לאחר ${parts.join(" ו-")}` : "מיידית"}${hour != null ? `, בשעה ${hour}:00` : ""}`;
}

type Tpl = { id: string; title: string; channels: string[] };

function StepFields({ sequenceId, templates, step }: { sequenceId: string; templates: Tpl[]; step?: { id: string; delayMinutes: number; sendHour: number | null; channel: string; templateId: string | null; subject: string | null; body: string } }) {
  const dm = step?.delayMinutes ?? 0;
  return (
    <>
      <input type="hidden" name="sequenceId" value={sequenceId} />
      {step && <input type="hidden" name="id" value={step.id} />}
      <div className="grid grid-cols-4 gap-2">
        <Field label="ימים"><input type="number" name="delayDays" min={0} defaultValue={Math.floor(dm / 1440)} className="input" /></Field>
        <Field label="שעות"><input type="number" name="delayHours" min={0} max={23} defaultValue={Math.floor((dm % 1440) / 60)} className="input" /></Field>
        <Field label="דקות"><input type="number" name="delayMinutes" min={0} max={59} defaultValue={dm % 60} className="input" /></Field>
        <Field label="שעת שליחה"><input type="number" name="sendHour" min={0} max={23} defaultValue={step?.sendHour ?? ""} placeholder="—" className="input" /></Field>
      </div>
      <p className="text-xs text-zinc-500">ההשהיה נספרת מהשלב הקודם (או מההצטרפות). אם הוגדרה שעת שליחה – ההודעה תישלח בשעה זו ביום שבו מסתיימת ההשהיה.</p>
      <Field label="ערוץ"><Select name="channel" options={CHANNELS} defaultValue={step?.channel ?? "WHATSAPP"} /></Field>
      <Field label="מסר מהספריה">
        <select name="templateId" defaultValue={step?.templateId ?? ""} className="input">
          <option value="">— תוכן חופשי —</option>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.title} ({t.channels.map((c) => labelOf(CHANNELS, c)).join("/")})</option>)}
        </select>
      </Field>
      <Field label="נושא (למייל, אופציונלי)"><input name="subject" defaultValue={step?.subject ?? ""} className="input" /></Field>
      <Field label="תוכן חופשי (גובר על המסר מהספריה)"><textarea name="body" defaultValue={step?.body ?? ""} className="input" /></Field>
    </>
  );
}

export default async function SequencePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const seq = await db.sequence.findUnique({
    where: { id },
    include: {
      steps: { orderBy: { position: "asc" }, include: { template: true } },
      enrollments: { orderBy: { createdAt: "desc" }, take: 200, include: { customer: true } },
      triggerList: true,
    },
  });
  if (!seq) notFound();
  const [lists, templates] = await Promise.all([
    db.list.findMany({ orderBy: { name: "asc" } }),
    db.messageTemplate.findMany({ orderBy: { title: "asc" }, select: { id: true, title: true, channels: true } }),
  ]);

  return (
    <div>
      <PageHeader title={seq.name} subtitle={seq.description} actions={seq.active ? <Badge color="emerald">פעילה</Badge> : <Badge>מושהית</Badge>} />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card title="תרשים הסדרה" actions={<ModalForm trigger="+ שלב" triggerClass="btn-primary btn-sm" title="שלב חדש" action={saveStep}><StepFields sequenceId={id} templates={templates} /></ModalForm>}>
          <div className="flex flex-col items-center">
            <div className="rounded-full bg-violet-100 px-4 py-2 text-sm font-medium text-violet-900">▶ הצטרפות {seq.triggerList ? `לרשימה: ${seq.triggerList.name}` : "ידנית"}</div>
            {seq.steps.map((st, i) => (
              <div key={st.id} className="flex w-full max-w-xl flex-col items-center">
                <div className="h-6 w-px bg-zinc-300" />
                <div className="text-xs text-zinc-500">⏱ {delayText(st.delayMinutes, st.sendHour)}</div>
                <div className="h-4 w-px bg-zinc-300" />
                <div className="w-full rounded-xl border border-zinc-200 bg-white p-3 shadow-xs">
                  <div className="flex items-center gap-2">
                    <span className="flex size-6 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{i + 1}</span>
                    <Badge color="emerald">{labelOf(CHANNELS, st.channel)}</Badge>
                    <span className="text-sm font-medium">{st.template?.title ?? "תוכן חופשי"}</span>
                    <span className="ms-auto flex gap-0.5">
                      <ActionButton action={moveStep} fields={{ id: st.id, dir: "-1" }} className="btn-ghost btn-sm">↑</ActionButton>
                      <ActionButton action={moveStep} fields={{ id: st.id, dir: "1" }} className="btn-ghost btn-sm">↓</ActionButton>
                      <ModalForm trigger="עריכה" triggerClass="btn-ghost btn-sm" title={`עריכת שלב ${i + 1}`} action={saveStep}><StepFields sequenceId={id} templates={templates} step={st} /></ModalForm>
                      <ActionButton action={deleteStep} fields={{ id: st.id }} className="btn-ghost btn-sm text-zinc-400" confirm="למחוק את השלב?">×</ActionButton>
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-zinc-600">{st.body || st.template?.body}</p>
                </div>
              </div>
            ))}
            <div className="h-6 w-px bg-zinc-300" />
            <div className="rounded-full bg-zinc-100 px-4 py-2 text-sm text-zinc-600">■ סיום</div>
          </div>
        </Card>
        <div className="space-y-4">
          <Card title="הגדרות">
            <ActionForm action={saveSequence} className="space-y-3" showSuccess>
              <input type="hidden" name="id" value={id} />
              <Field label="שם"><input name="name" defaultValue={seq.name} className="input" /></Field>
              <Field label="תיאור"><textarea name="description" defaultValue={seq.description ?? ""} className="input" /></Field>
              <Field label="הפעלה בהצטרפות לרשימה">
                <select name="triggerListId" className="input" defaultValue={seq.triggerListId ?? ""}><option value="">— ללא —</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
              </Field>
              <Field label="סטטוס"><select name="active" defaultValue={seq.active ? "yes" : "no"} className="input"><option value="yes">פעילה</option><option value="no">מושהית</option></select></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="stopOnListExit" defaultChecked={seq.stopOnListExit} className="size-4 accent-brand-600" /> עצירה ביציאה מהרשימה</label>
              <div className="flex justify-end"><SubmitButton>שמירה</SubmitButton></div>
            </ActionForm>
          </Card>
          <Card title="רישום ידני של רשימה קיימת">
            <ActionForm action={enrollListMembers} className="flex gap-2" showSuccess>
              <input type="hidden" name="sequenceId" value={id} />
              <select name="listId" className="input" defaultValue=""><option value="">בחירת רשימה…</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
              <SubmitButton className="btn-secondary">רישום</SubmitButton>
            </ActionForm>
          </Card>
          <Card title={`רשומים (${seq.enrollments.length})`}>
            <ul className="max-h-96 space-y-1 overflow-y-auto text-sm">
              {seq.enrollments.map((e) => (
                <li key={e.id} className="flex items-center gap-2">
                  <Link href={`/customers/${e.customerId}`} className="link">{e.customer.firstName} {e.customer.lastName}</Link>
                  <Badge color={e.status === "ACTIVE" ? "emerald" : e.status === "COMPLETED" ? "violet" : "zinc"}>{e.status === "ACTIVE" ? `שלב ${e.nextPosition + 1}` : e.status === "COMPLETED" ? "הושלם" : "נעצר"}</Badge>
                  {e.status === "ACTIVE" && e.nextRunAt && <span className="text-xs text-zinc-400">{formatDateTime(e.nextRunAt)}</span>}
                  {e.status === "ACTIVE" && <span className="ms-auto"><ActionButton action={stopEnrollment} fields={{ id: e.id }} className="btn-ghost btn-sm">עצירה</ActionButton></span>}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
