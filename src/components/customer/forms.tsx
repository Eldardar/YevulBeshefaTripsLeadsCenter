"use client";

import { useMemo, useRef, useState } from "react";
import { ActionForm, SubmitButton, useModalClose } from "../client";
import type { ActionState } from "@/lib/action";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

export type TemplateOption = {
  id: string;
  title: string;
  path: string; // "טיולים / כרתים"
  channels: string[];
  kind: string;
  body: string;
  subject: string | null;
  mediaUrl: string | null;
};

export type NoteOption = { id: string; title: string; path: string; body: string };

const CH_LABEL: Record<string, string> = { WHATSAPP: "ווצאפ", SMS: "SMS", EMAIL: "מייל" };

export function TemplatePicker({ templates, channel, onPick }: { templates: TemplateOption[]; channel?: string; onPick: (t: TemplateOption) => void }) {
  const [folder, setFolder] = useState("");
  const [q, setQ] = useState("");
  const filtered = templates.filter((t) => (!channel || t.channels.includes(channel)) && (!folder || t.path.startsWith(folder)) && (!q || t.title.includes(q) || t.body.includes(q)));
  const folders = useMemo(() => {
    const s = new Set<string>();
    for (const t of templates) {
      const parts = t.path.split(" / ");
      for (let i = 1; i <= parts.length; i++) s.add(parts.slice(0, i).join(" / "));
    }
    return [...s].sort();
  }, [templates]);
  return (
    <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-2">
      <div className="mb-2 flex gap-2">
        <select className="input py-1 text-xs" value={folder} onChange={(e) => setFolder(e.target.value)}>
          <option value="">כל התיקיות</option>
          {folders.map((f) => (
            <option key={f} value={f}>{f}</option>
          ))}
        </select>
        <input className="input py-1 text-xs" placeholder="חיפוש מסר…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="max-h-40 space-y-1 overflow-y-auto">
        {filtered.length === 0 && <div className="p-2 text-xs text-zinc-500">אין מסרים מתאימים לערוץ זה</div>}
        {filtered.map((t) => (
          <button key={t.id} type="button" onClick={() => onPick(t)} className="block w-full rounded-md bg-white px-2 py-1.5 text-right text-xs ring-1 ring-zinc-200 hover:ring-brand-400">
            <span className="font-medium">{t.title}</span>
            <span className="text-zinc-400"> · {t.path}</span>
            <div className="truncate text-zinc-500">{t.body}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

export function MessageComposer({
  action,
  customerId,
  templates,
  defaultChannel = "WHATSAPP",
  fixedChannel,
  onDone,
  compact,
}: {
  action: Action;
  customerId: string;
  templates: TemplateOption[];
  defaultChannel?: string;
  fixedChannel?: boolean;
  onDone?: () => void;
  compact?: boolean;
}) {
  const [channel, setChannel] = useState(defaultChannel);
  const [body, setBody] = useState("");
  const [subject, setSubject] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [showLib, setShowLib] = useState(!compact);
  const ref = useRef<HTMLTextAreaElement>(null);
  const closeModal = useModalClose();
  return (
    <ActionForm
      action={action}
      onDone={() => {
        setBody("");
        setSubject("");
        setTemplateId("");
        setMediaUrl("");
        onDone?.();
        closeModal?.();
      }}
      className="space-y-2"
    >
      <input type="hidden" name="customerId" value={customerId} />
      <input type="hidden" name="templateId" value={templateId} />
      <input type="hidden" name="mediaUrl" value={mediaUrl} />
      <input type="hidden" name="channel" value={channel} />
      {!fixedChannel && (
        <div className="flex gap-1">
          {["WHATSAPP", "SMS", "EMAIL"].map((c) => (
            <button key={c} type="button" onClick={() => setChannel(c)} className={channel === c ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>
              {CH_LABEL[c]}
            </button>
          ))}
          <button type="button" className="btn-ghost btn-sm ms-auto" onClick={() => setShowLib((v) => !v)}>
            {showLib ? "הסתרת ספריה" : "ספריית מסרים"}
          </button>
        </div>
      )}
      {fixedChannel && (
        <button type="button" className="btn-ghost btn-sm" onClick={() => setShowLib((v) => !v)}>
          {showLib ? "הסתרת ספריית מסרים" : "📚 בחירה מספריית מסרים"}
        </button>
      )}
      {showLib && (
        <TemplatePicker
          templates={templates}
          channel={channel}
          onPick={(t) => {
            setBody(t.body);
            setSubject(t.subject ?? "");
            setTemplateId(t.id);
            setMediaUrl(t.mediaUrl ?? "");
            ref.current?.focus();
          }}
        />
      )}
      {channel === "EMAIL" && <input name="subject" className="input" placeholder="נושא המייל" value={subject} onChange={(e) => setSubject(e.target.value)} />}
      <textarea ref={ref} name="body" className="input min-h-28" placeholder="כתיבת הודעה… אפשר להשתמש ב-{{שם_פרטי}}, {{שם_נציג}}" value={body} onChange={(e) => setBody(e.target.value)} />
      {mediaUrl && <div className="text-xs text-zinc-500">מצורף: <span dir="ltr">{mediaUrl}</span></div>}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-1.5"><input type="radio" name="when" value="now" checked={when === "now"} onChange={() => setWhen("now")} className="accent-brand-600" /> שליחה מיידית</label>
        <label className="flex items-center gap-1.5"><input type="radio" name="when" value="later" checked={when === "later"} onChange={() => setWhen("later")} className="accent-brand-600" /> תזמון</label>
        {when === "later" && <input type="datetime-local" name="scheduledAt" className="input w-auto py-1" required />}
        <div className="ms-auto"><SubmitButton pendingText="שולח…">{when === "now" ? "שליחה" : "תזמון שליחה"}</SubmitButton></div>
      </div>
    </ActionForm>
  );
}

export function NoteForm({
  action,
  customerId,
  inquiryId,
  notes,
  reps,
  currentUserId,
  onDone,
}: {
  action: Action;
  customerId: string;
  inquiryId?: string | null;
  notes: NoteOption[];
  reps: { id: string; name: string }[];
  currentUserId: string;
  onDone?: () => void;
}) {
  const [body, setBody] = useState("");
  const [withTask, setWithTask] = useState(false);
  const closeModal = useModalClose();
  return (
    <ActionForm action={action} onDone={() => { setBody(""); onDone?.(); closeModal?.(); }} className="space-y-3">
      <input type="hidden" name="customerId" value={customerId} />
      {inquiryId && <input type="hidden" name="inquiryId" value={inquiryId} />}
      <select className="input" value="" onChange={(e) => { const n = notes.find((x) => x.id === e.target.value); if (n) setBody((b) => (b ? b + "\n" : "") + n.body); }}>
        <option value="">📚 הוספה מספריית הערות…</option>
        {[...new Set(notes.map((n) => n.path))].map((p) => (
          <optgroup key={p} label={p}>
            {notes.filter((n) => n.path === p).map((n) => <option key={n.id} value={n.id}>{n.title}</option>)}
          </optgroup>
        ))}
      </select>
      <textarea name="body" className="input min-h-32" placeholder="סיכום שיחה / הערה…" value={body} onChange={(e) => setBody(e.target.value)} required />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="important" className="size-4 accent-amber-500" /> ⭐ מידע חשוב (יופיע בציר המצומצם)</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={withTask} onChange={(e) => setWithTask(e.target.checked)} className="size-4 accent-brand-600" /> יצירת תזכורת פולואפ</label>
      {withTask && (
        <div className="grid gap-2 rounded-lg bg-zinc-50 p-3 sm:grid-cols-2">
          <div><label className="label">מועד</label><input type="datetime-local" name="followupAt" className="input" required /></div>
          <div>
            <label className="label">להעביר לנציג</label>
            <select name="assigneeId" className="input" defaultValue={currentUserId}>
              {reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2"><label className="label">הערה לתזכורת</label><input name="followupNote" className="input" placeholder="ברירת מחדל: תחילת ההערה" /></div>
        </div>
      )}
      <div className="flex justify-end"><SubmitButton>שמירה</SubmitButton></div>
    </ActionForm>
  );
}
