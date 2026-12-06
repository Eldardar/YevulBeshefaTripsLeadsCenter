import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CHANNELS, TEMPLATE_KINDS, labelOf } from "@/lib/constants";
import { PLACEHOLDERS } from "@/lib/templates";
import { Badge, Card, CheckGroup, Empty, Field, PageHeader, Select, TabLinks, cx } from "@/components/ui";
import { ActionButton, ModalForm } from "@/components/client";
import { deleteFolder, deleteTemplate, saveFolder, saveMessageTemplate, saveNoteTemplate } from "@/app/actions/marketing";

export const metadata = { title: "ספריית מסרים והערות" };

type Folder = { id: string; name: string; parentId: string | null };

function Tree({ folders, parentId, active, base, depth = 0 }: { folders: Folder[]; parentId: string | null; active?: string; base: string; depth?: number }) {
  const kids = folders.filter((f) => f.parentId === parentId);
  if (!kids.length) return null;
  return (
    <ul className={cx(depth > 0 && "ms-3 border-s border-zinc-200 ps-2")}>
      {kids.map((f) => (
        <li key={f.id}>
          <Link href={`${base}&folder=${f.id}`} className={cx("block rounded-md px-2 py-1 text-sm", active === f.id ? "bg-brand-100 font-semibold text-brand-800" : "hover:bg-zinc-100")}>
            📁 {f.name}
          </Link>
          <Tree folders={folders} parentId={f.id} active={active} base={base} depth={depth + 1} />
        </li>
      ))}
    </ul>
  );
}

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ tab?: string; folder?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const tab = sp.tab === "notes" ? "notes" : "messages";
  const folders: Folder[] = tab === "notes" ? await db.noteFolder.findMany({ orderBy: [{ sort: "asc" }, { name: "asc" }] }) : await db.messageFolder.findMany({ orderBy: [{ sort: "asc" }, { name: "asc" }] });
  const folderId = sp.folder && folders.some((f) => f.id === sp.folder) ? sp.folder : folders.find((f) => !f.parentId)?.id;
  const folder = folders.find((f) => f.id === folderId);
  const base = `/library?tab=${tab}`;

  const msgs = tab === "messages" && folderId ? await db.messageTemplate.findMany({ where: { folderId }, orderBy: { title: "asc" } }) : [];
  const notes = tab === "notes" && folderId ? await db.noteTemplate.findMany({ where: { folderId }, orderBy: { sort: "asc" } }) : [];

  const placeholderHelp = (
    <p className="text-xs text-zinc-500">משתנים זמינים: {PLACEHOLDERS.map((p) => <code key={p.key} className="me-1 rounded bg-zinc-100 px-1" title={p.label}>{`{{${p.key}}}`}</code>)}</p>
  );

  return (
    <div>
      <PageHeader title="ספריית מסרים והערות" subtitle="מסרים מוכנים לשליחה מיידית בפלטפורמות השונות, ותבניות להערות ותזכורות סיכום שיחה" />
      <div className="mb-4">
        <TabLinks active={tab} tabs={[{ key: "messages", label: "ספריית מסרים והודעות", href: "/library?tab=messages" }, { key: "notes", label: "ספריית הערות ותזכורות סיכום שיחה", href: "/library?tab=notes" }]} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <Card title="תיקיות" actions={
          <ModalForm trigger="+" triggerClass="btn-ghost btn-sm" title="תיקיה חדשה" action={saveFolder}>
            <input type="hidden" name="kind" value={tab} />
            <Field label="שם"><input name="name" className="input" required /></Field>
            <Field label="תיקיית אב">
              <select name="parentId" className="input" defaultValue=""><option value="">(תיקיה ראשית)</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
            </Field>
          </ModalForm>
        }>
          {folders.length === 0 ? <Empty>אין תיקיות</Empty> : <Tree folders={folders} parentId={null} active={folderId} base={base} />}
        </Card>
        <div>
          {folder ? (
            <Card
              title={`📁 ${folder.name}`}
              actions={
                <>
                  <ModalForm trigger="שינוי שם" triggerClass="btn-ghost btn-sm" title="שינוי שם תיקיה" action={saveFolder}>
                    <input type="hidden" name="kind" value={tab} /><input type="hidden" name="id" value={folder.id} />
                    <Field label="שם"><input name="name" defaultValue={folder.name} className="input" /></Field>
                  </ModalForm>
                  <ActionButton action={deleteFolder} fields={{ kind: tab, id: folder.id }} className="btn-ghost btn-sm text-red-600" confirm="מחיקת התיקיה תמחק גם את כל התוכן ותתי-התיקיות. להמשיך?">מחיקה</ActionButton>
                  {tab === "messages" ? (
                    <ModalForm trigger="+ מסר חדש" triggerClass="btn-primary btn-sm" title="מסר חדש" action={saveMessageTemplate} wide>
                      <MessageFields folderId={folder.id} />
                      {placeholderHelp}
                    </ModalForm>
                  ) : (
                    <ModalForm trigger="+ הערה חדשה" triggerClass="btn-primary btn-sm" title="תבנית הערה חדשה" action={saveNoteTemplate}>
                      <input type="hidden" name="folderId" value={folder.id} />
                      <Field label="כותרת"><input name="title" className="input" required /></Field>
                      <Field label="תוכן"><textarea name="body" className="input min-h-28" required /></Field>
                    </ModalForm>
                  )}
                </>
              }
            >
              <div className="space-y-2">
                {tab === "messages" && msgs.length === 0 && <Empty>אין מסרים בתיקיה</Empty>}
                {tab === "notes" && notes.length === 0 && <Empty>אין תבניות בתיקיה</Empty>}
                {msgs.map((m) => (
                  <div key={m.id} className="rounded-lg border border-zinc-200 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{m.title}</span>
                      <Badge color="violet">{labelOf(TEMPLATE_KINDS, m.kind)}</Badge>
                      {m.channels.map((c) => <Badge key={c} color="emerald">{labelOf(CHANNELS, c)}</Badge>)}
                      <span className="ms-auto flex gap-1">
                        <ModalForm trigger="עריכה" triggerClass="btn-ghost btn-sm" title="עריכת מסר" action={saveMessageTemplate} wide>
                          <MessageFields folderId={m.folderId} t={m} />
                          {placeholderHelp}
                        </ModalForm>
                        <ActionButton action={deleteTemplate} fields={{ kind: "messages", id: m.id }} className="btn-ghost btn-sm text-zinc-400" confirm="למחוק את המסר?">×</ActionButton>
                      </span>
                    </div>
                    {m.subject && <div className="mt-1 text-sm font-medium">נושא: {m.subject}</div>}
                    <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-700">{m.body}</p>
                    {m.mediaUrl && <div className="mt-1 text-xs text-zinc-500" dir="ltr">{m.mediaUrl}</div>}
                  </div>
                ))}
                {notes.map((n) => (
                  <div key={n.id} className="rounded-lg border border-zinc-200 p-3">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{n.title}</span>
                      <span className="ms-auto flex gap-1">
                        <ModalForm trigger="עריכה" triggerClass="btn-ghost btn-sm" title="עריכת תבנית" action={saveNoteTemplate}>
                          <input type="hidden" name="id" value={n.id} /><input type="hidden" name="folderId" value={n.folderId} />
                          <Field label="כותרת"><input name="title" defaultValue={n.title} className="input" /></Field>
                          <Field label="תוכן"><textarea name="body" defaultValue={n.body} className="input min-h-28" /></Field>
                        </ModalForm>
                        <ActionButton action={deleteTemplate} fields={{ kind: "notes", id: n.id }} className="btn-ghost btn-sm text-zinc-400" confirm="למחוק?">×</ActionButton>
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-700">{n.body}</p>
                  </div>
                ))}
              </div>
            </Card>
          ) : (
            <Empty>צרו תיקיה כדי להתחיל</Empty>
          )}
        </div>
      </div>
    </div>
  );
}

function MessageFields({ folderId, t }: { folderId: string; t?: { id: string; title: string; kind: string; channels: string[]; subject: string | null; body: string; mediaUrl: string | null } }) {
  return (
    <>
      {t && <input type="hidden" name="id" value={t.id} />}
      <input type="hidden" name="folderId" value={folderId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="כותרת"><input name="title" defaultValue={t?.title} className="input" required /></Field>
        <Field label="סוג"><Select name="kind" options={TEMPLATE_KINDS} defaultValue={t?.kind ?? "SHORT"} /></Field>
      </div>
      <Field label="ערוצים"><CheckGroup name="channels" options={CHANNELS} values={t?.channels ?? ["WHATSAPP"]} columns={3} /></Field>
      <Field label="נושא (למייל)"><input name="subject" defaultValue={t?.subject ?? ""} className="input" /></Field>
      <Field label="תוכן"><textarea name="body" defaultValue={t?.body} className="input min-h-36" required /></Field>
      <Field label="קישור למדיה (תמונה / וידאו / PDF)"><input name="mediaUrl" defaultValue={t?.mediaUrl ?? ""} className="input" dir="ltr" /></Field>
    </>
  );
}
