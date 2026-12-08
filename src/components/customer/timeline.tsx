import type { Interaction, User } from "@prisma/client";
import { CALL_OUTCOMES, INTERACTION_TYPES, labelOf } from "@/lib/constants";
import { formatDateTime } from "@/lib/time";
import { Icon } from "../icons";
import { Badge, cx } from "../ui";
import { ActionButton } from "../client";
import { toggleImportant } from "@/app/actions/customers";

const TYPE_STYLE: Record<string, { icon: string; color: string }> = {
  NOTE: { icon: "note", color: "bg-amber-100 text-amber-800" },
  CALL: { icon: "phone", color: "bg-sky-100 text-sky-800" },
  WHATSAPP: { icon: "message", color: "bg-emerald-100 text-emerald-800" },
  SMS: { icon: "message", color: "bg-teal-100 text-teal-800" },
  EMAIL: { icon: "mail", color: "bg-indigo-100 text-indigo-800" },
  STATUS: { icon: "kanban", color: "bg-violet-100 text-violet-800" },
  FORM: { icon: "list", color: "bg-brand-100 text-brand-800" },
  LIST: { icon: "list", color: "bg-zinc-100 text-zinc-700" },
  ORDER: { icon: "receipt", color: "bg-emerald-100 text-emerald-800" },
  TASK: { icon: "clock", color: "bg-orange-100 text-orange-800" },
  DOCUMENT: { icon: "receipt", color: "bg-zinc-100 text-zinc-700" },
  SYSTEM: { icon: "settings", color: "bg-zinc-100 text-zinc-600" },
};

export function Timeline({ items }: { items: (Interaction & { author: User | null })[] }) {
  if (items.length === 0) return <div className="p-4 text-center text-sm text-zinc-500">אין עדיין אינטראקציות</div>;
  return (
    <ol className="relative space-y-3 before:absolute before:inset-y-2 before:right-4 before:w-px before:bg-zinc-200">
      {items.map((it) => {
        const st = TYPE_STYLE[it.type] ?? TYPE_STYLE.SYSTEM;
        const meta = (it.meta ?? {}) as Record<string, unknown>;
        return (
          <li key={it.id} className="relative flex gap-3">
            <span className={cx("relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-white", st.color)}>
              <Icon name={st.icon} />
            </span>
            <div className={cx("min-w-0 flex-1 rounded-lg border px-3 py-2", it.important ? "border-amber-300 bg-amber-50/50" : "border-zinc-100 bg-white")}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
                <span className="font-semibold text-zinc-700">{labelOf(INTERACTION_TYPES, it.type)}</span>
                {it.direction && <Badge color={it.direction === "IN" ? "sky" : "zinc"}>{it.direction === "IN" ? "נכנס" : "יוצא"}</Badge>}
                {it.callOutcome && <Badge color="sky">{labelOf(CALL_OUTCOMES, it.callOutcome)}</Badge>}
                {it.automatic && <Badge color="violet">אוטומטי</Badge>}
                <span>{formatDateTime(it.createdAt)}</span>
                {it.author && <span>· {it.author.name}</span>}
                <span className="ms-auto">
                  <ActionButton action={toggleImportant} fields={{ id: it.id }} className={cx("btn-ghost btn-sm", it.important ? "text-amber-500" : "text-zinc-300")}>
                    ★
                  </ActionButton>
                </span>
              </div>
              {it.subject && <div className="mt-1 text-sm font-medium">{it.subject}</div>}
              {it.body && <div className="mt-1 whitespace-pre-wrap text-sm text-zinc-800">{it.body}</div>}
              {typeof meta.recordingUrl === "string" && (
                <a href={meta.recordingUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs link">🎧 הקלטת שיחה</a>
              )}
              {typeof meta.provider === "string" && meta.provider === "sandbox" && (
                <div className="mt-1 text-[11px] text-zinc-400">נשלח במצב סנדבוקס (ללא שליחה בפועל)</div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const TICKS: Record<string, { mark: string; cls: string; title: string }> = {
  accepted: { mark: "🕓", cls: "text-zinc-400", title: "בתור לשליחה" },
  sent: { mark: "✓", cls: "text-zinc-400", title: "נשלח" },
  delivered: { mark: "✓✓", cls: "text-zinc-400", title: "נמסר" },
  read: { mark: "✓✓", cls: "text-sky-500", title: "נקרא" },
  failed: { mark: "⚠", cls: "text-red-600", title: "לא נמסר" },
};

type WaMedia = { id: string; mime: string | null; kind: string; filename: string | null; link?: string };

function MediaPreview({ media }: { media: WaMedia }) {
  const src = `/api/whatsapp/media/${encodeURIComponent(media.id)}`;
  if (media.kind === "image" || media.kind === "sticker")
    return <a href={src} target="_blank" rel="noreferrer"><img src={src} alt="" loading="lazy" className="mb-1 max-h-60 rounded-lg" /></a>;
  if (media.kind === "video") return <video src={src} controls preload="none" className="mb-1 max-h-60 rounded-lg" />;
  if (media.kind === "audio" || media.kind === "voice") return <audio src={src} controls preload="none" className="mb-1 w-56" />;
  return <a href={src} target="_blank" rel="noreferrer" className="mb-1 inline-block link">📎 {media.filename ?? "פתיחת קובץ"}</a>;
}

export function ChatPane({ items, channel }: { items: Interaction[]; channel: string }) {
  const bubbles = items.filter((i) => i.type === channel).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  if (bubbles.length === 0) return <div className="p-6 text-center text-sm text-zinc-500">אין עדיין הודעות בערוץ זה</div>;
  return (
    <div className="space-y-2">
      {bubbles.map((m) => {
        const meta = (m.meta ?? {}) as Record<string, unknown>;
        const media = meta.waMedia as WaMedia | undefined;
        const tick = typeof meta.waStatus === "string" ? TICKS[meta.waStatus] : undefined;
        const mediaOnly = media && /^(📷|🎬|🎤|📎|מדבקה)/.test(m.body);
        return (
          <div key={m.id} className={cx("flex", m.direction === "IN" ? "justify-start" : "justify-end")}>
            <div className={cx("max-w-[80%] rounded-2xl px-3 py-2 text-sm shadow-xs", m.direction === "IN" ? "rounded-tr-sm bg-white ring-1 ring-zinc-200" : channel === "WHATSAPP" ? "rounded-tl-sm bg-emerald-100" : "rounded-tl-sm bg-brand-100", meta.waStatus === "failed" && "ring-1 ring-red-300")}>
              {m.subject && <div className="mb-1 font-semibold">{m.subject}</div>}
              {media && <MediaPreview media={media} />}
              {!mediaOnly && <div className="whitespace-pre-wrap">{m.body}</div>}
              {typeof meta.waError === "string" && <div className="mt-1 text-xs text-red-700">{meta.waError}</div>}
              <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-zinc-500" dir="ltr">
                {tick && <span className={tick.cls} title={tick.title}>{tick.mark}</span>}
                <span>{formatDateTime(m.createdAt)}</span>
                {typeof meta.waTemplate === "string" && <span dir="rtl">· תבנית</span>}
                {meta.source === "business-app" && <span dir="rtl">· מהאפליקציה</span>}
                {meta.provider === "sandbox" && <span dir="rtl">· סנדבוקס</span>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
