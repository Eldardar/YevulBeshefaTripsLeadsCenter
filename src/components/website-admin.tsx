"use client";

import { createContext, useActionState, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { ActionState } from "@/lib/action";
import { SubmitButton } from "./client";
import { cx } from "./ui";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

// ---------------------------------------------------------------------------
// Rich text editor (contentEditable + toolbar, with an HTML source mode).
// The server sanitizes everything on save, so this only needs to be convenient.
// ---------------------------------------------------------------------------

const TOOLS: { cmd: string; arg?: string; label: ReactNode; title: string }[] = [
  { cmd: "bold", label: <b>B</b>, title: "מודגש" },
  { cmd: "italic", label: <i>I</i>, title: "נטוי" },
  { cmd: "underline", label: <u>U</u>, title: "קו תחתון" },
  { cmd: "formatBlock", arg: "h3", label: "H3", title: "כותרת" },
  { cmd: "formatBlock", arg: "h4", label: "H4", title: "כותרת משנה" },
  { cmd: "formatBlock", arg: "p", label: "¶", title: "פסקה" },
  { cmd: "insertUnorderedList", label: "•", title: "רשימה" },
  { cmd: "insertOrderedList", label: "1.", title: "רשימה ממוספרת" },
  { cmd: "justifyRight", label: "⇥", title: "יישור לימין" },
  { cmd: "justifyCenter", label: "↔", title: "מרכוז" },
  { cmd: "removeFormat", label: "⌫", title: "ניקוי עיצוב" },
];

export function RichEditor({ value, onChange, small, placeholder }: { value: string; onChange: (html: string) => void; small?: boolean; placeholder?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState(false);
  const last = useRef(value);

  // Only push external values into the DOM (typing would otherwise reset the caret)
  useEffect(() => {
    if (!source && ref.current && value !== last.current) {
      ref.current.innerHTML = value;
      last.current = value;
    }
  }, [value, source]);
  useEffect(() => {
    if (!source && ref.current) ref.current.innerHTML = last.current;
  }, [source]);

  const emit = () => {
    const html = ref.current?.innerHTML ?? "";
    const v = html === "<br>" ? "" : html;
    last.current = v;
    onChange(v);
  };
  const run = (cmd: string, arg?: string) => {
    ref.current?.focus();
    document.execCommand(cmd, false, arg);
    emit();
  };
  const link = () => {
    const href = window.prompt("כתובת הקישור (https://… או /עמוד/)");
    if (href === null) return;
    if (!href) return run("unlink");
    run("createLink", href);
  };

  return (
    <div className="rounded-lg border border-zinc-300 bg-white focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-zinc-200 bg-zinc-50 px-1.5 py-1">
        {!source &&
          TOOLS.map((t) => (
            <button
              key={t.title}
              type="button"
              title={t.title}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => run(t.cmd, t.arg)}
              className="min-w-7 rounded px-1.5 py-0.5 text-xs text-zinc-700 hover:bg-zinc-200"
            >
              {t.label}
            </button>
          ))}
        {!source && (
          <button type="button" title="קישור" onMouseDown={(e) => e.preventDefault()} onClick={link} className="rounded px-1.5 py-0.5 text-xs text-zinc-700 hover:bg-zinc-200">
            🔗
          </button>
        )}
        <button type="button" onClick={() => setSource((s) => !s)} className={cx("ms-auto rounded px-2 py-0.5 text-[11px] font-mono", source ? "bg-brand-600 text-white" : "text-zinc-500 hover:bg-zinc-200")}>
          HTML
        </button>
      </div>
      {source ? (
        <textarea
          dir="ltr"
          value={value}
          onChange={(e) => {
            last.current = e.target.value;
            onChange(e.target.value);
          }}
          className={cx("block w-full resize-y rounded-b-lg border-0 bg-white p-2.5 font-mono text-xs outline-none", small ? "min-h-20" : "min-h-40")}
        />
      ) : (
        <div
          ref={ref}
          contentEditable
          suppressContentEditableWarning
          dir="rtl"
          data-placeholder={placeholder}
          onInput={emit}
          onBlur={emit}
          className={cx("rich-editor prose-sm max-w-none overflow-auto p-2.5 text-sm outline-none", small ? "min-h-12" : "min-h-36")}
        />
      )}
    </div>
  );
}

// Form-field version (posts a hidden input)
export function RichInput({ name, defaultValue, small }: { name: string; defaultValue?: string | null; small?: boolean }) {
  const [v, setV] = useState(defaultValue ?? "");
  return (
    <>
      <input type="hidden" name={name} value={v} />
      <RichEditor value={v} onChange={setV} small={small} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Image picker: URL + upload + media library
// ---------------------------------------------------------------------------

type MediaItem = { id: string; url: string; fileName: string; alt: string | null };

export async function uploadImage(file: File): Promise<{ url?: string; error?: string }> {
  const fd = new FormData();
  fd.append("file", file);
  try {
    const res = await fetch("/website/media/upload", { method: "POST", body: fd });
    const j = await res.json();
    return res.ok ? { url: j.url } : { error: j.error ?? "ההעלאה נכשלה" };
  } catch {
    return { error: "ההעלאה נכשלה" };
  }
}

export function ImagePicker({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [items, setItems] = useState<MediaItem[] | null>(null);

  const openLibrary = async () => {
    dlg.current?.showModal();
    if (!items) {
      const res = await fetch("/website/media/list");
      setItems(res.ok ? await res.json() : []);
    }
  };

  return (
    <div className="flex items-start gap-2">
      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-zinc-200 bg-[repeating-conic-gradient(#f4f4f5_0_25%,#fff_0_50%)] bg-[length:12px_12px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {value ? <img src={value} alt="" className="max-h-full max-w-full object-contain" /> : <span className="text-[10px] text-zinc-400">אין תמונה</span>}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <input value={value} onChange={(e) => onChange(e.target.value)} className="input py-1.5 text-xs" dir="ltr" placeholder="/media/… או https://…" />
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? "מעלה…" : "העלאה"}
          </button>
          <button type="button" className="btn-ghost btn-sm" onClick={openLibrary}>
            מהספרייה
          </button>
          {value && (
            <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => onChange("")}>
              הסרה
            </button>
          )}
        </div>
        {err && <p className="text-xs text-red-600">{err}</p>}
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setBusy(true);
            setErr("");
            const r = await uploadImage(f);
            setBusy(false);
            if (r.url) {
              onChange(r.url);
              setItems(null);
            } else setErr(r.error ?? "");
          }}
        />
      </div>
      <dialog ref={dlg} className="m-auto w-[calc(100%-2rem)] max-w-3xl rounded-2xl p-0 shadow-2xl" dir="rtl" onClick={(e) => e.target === dlg.current && dlg.current?.close()}>
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
          <h3 className="text-base font-semibold">ספריית מדיה</h3>
          <button type="button" className="btn-ghost btn-sm text-lg leading-none" onClick={() => dlg.current?.close()}>
            ×
          </button>
        </div>
        <div className="grid max-h-[70vh] grid-cols-3 gap-2 overflow-y-auto p-4 sm:grid-cols-5">
          {items === null && <p className="col-span-full text-sm text-zinc-500">טוען…</p>}
          {items?.length === 0 && <p className="col-span-full text-sm text-zinc-500">אין עדיין תמונות. העלו תמונה עם כפתור &quot;העלאה&quot;.</p>}
          {items?.map((m) => (
            <button
              key={m.id}
              type="button"
              title={m.fileName}
              className="aspect-square overflow-hidden rounded-lg border border-zinc-200 hover:ring-2 hover:ring-brand-500"
              onClick={() => {
                onChange(m.url);
                dlg.current?.close();
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.url} alt={m.alt ?? ""} className="size-full object-cover" loading="lazy" />
            </button>
          ))}
        </div>
      </dialog>
    </div>
  );
}

export function ImageInput({ name, defaultValue }: { name: string; defaultValue?: string | null }) {
  const [v, setV] = useState(defaultValue ?? "");
  return (
    <>
      <input type="hidden" name={name} value={v} />
      <ImagePicker value={v} onChange={setV} />
    </>
  );
}

// Upload area on the media page
export function MediaUploader() {
  const [state, setState] = useState<{ busy: boolean; msg: string; err: boolean }>({ busy: false, msg: "", err: false });
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div
      className="rounded-xl border-2 border-dashed border-zinc-300 p-6 text-center"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files.length) void upload(e.dataTransfer.files);
      }}
    >
      <p className="text-sm text-zinc-600">גררו תמונות לכאן או</p>
      <button type="button" className="btn-primary mt-2" disabled={state.busy} onClick={() => ref.current?.click()}>
        {state.busy ? "מעלה…" : "בחירת קבצים"}
      </button>
      <p className="mt-2 text-xs text-zinc-400">JPG / PNG / WEBP / GIF / AVIF, עד 8MB לתמונה</p>
      {state.msg && <p className={cx("mt-2 text-sm", state.err ? "text-red-600" : "text-brand-700")}>{state.msg}</p>}
      <input ref={ref} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,image/avif" className="hidden" onChange={(e) => e.target.files && upload(e.target.files)} />
    </div>
  );

  async function upload(files: FileList) {
    setState({ busy: true, msg: "", err: false });
    const errors: string[] = [];
    for (const f of Array.from(files)) {
      const r = await uploadImage(f);
      if (r.error) errors.push(`${f.name}: ${r.error}`);
    }
    if (ref.current) ref.current.value = "";
    setState({ busy: false, msg: errors.length ? errors.join(" · ") : "הועלה בהצלחה", err: errors.length > 0 });
    window.location.reload();
  }
}

// ---------------------------------------------------------------------------
// JSON document forms: a client-side state object posted as one hidden field.
// Used for the trip page sections and the site settings (nested + repeaters).
// ---------------------------------------------------------------------------

type Doc = Record<string, unknown>;
type Path = (string | number)[];
const DocCtx = createContext<{ get: (p: Path) => unknown; set: (p: Path, v: unknown) => void } | null>(null);

function getIn(o: unknown, p: Path): unknown {
  return p.reduce<unknown>((acc, k) => (acc == null ? undefined : (acc as Record<string | number, unknown>)[k]), o);
}
function setIn(o: unknown, p: Path, v: unknown): unknown {
  if (p.length === 0) return v;
  const [k, ...rest] = p;
  const base = Array.isArray(o) ? [...o] : { ...((o as Doc) ?? {}) };
  (base as Record<string | number, unknown>)[k] = setIn((o as Record<string | number, unknown> | undefined)?.[k], rest, v);
  return base;
}

const useDoc = () => {
  const c = useContext(DocCtx);
  if (!c) throw new Error("DocForm missing");
  return c;
};
const toPath = (p: string | Path): Path => (Array.isArray(p) ? p : p.split("."));

export function DocForm({
  action,
  initial,
  hidden,
  children,
  saveLabel = "שמירה",
  aside,
}: {
  action: Action;
  initial: Doc;
  hidden?: Record<string, string>;
  children: ReactNode;
  saveLabel?: string;
  aside?: ReactNode;
}) {
  const [doc, setDoc] = useState<Doc>(initial);
  const [dirty, setDirty] = useState(false);
  const [state, formAction] = useActionState(action, null);
  const get = useCallback((p: Path) => getIn(doc, p), [doc]);
  const set = useCallback((p: Path, v: unknown) => {
    setDoc((d) => setIn(d, p, v) as Doc);
    setDirty(true);
  }, []);
  useEffect(() => {
    if (state?.ok) setDirty(false);
  }, [state?.at, state?.ok]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  return (
    <DocCtx.Provider value={{ get, set }}>
      <form action={formAction} className="space-y-4">
        {Object.entries(hidden ?? {}).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <input type="hidden" name="payload" value={JSON.stringify(doc)} />
        {children}
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-2 border-t border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur lg:-mx-6 lg:px-6">
          <SubmitButton>{saveLabel}</SubmitButton>
          {dirty ? (
            <span className="text-xs text-amber-700">יש שינויים שלא נשמרו</span>
          ) : state?.ok ? (
            <span className="text-xs text-brand-700">✓ {state.message}</span>
          ) : null}
          {state?.error && <span className="rounded-md bg-red-50 px-2 py-1 text-xs text-red-700">{state.error}</span>}
          <div className="ms-auto flex flex-wrap items-center gap-2">{aside}</div>
        </div>
      </form>
    </DocCtx.Provider>
  );
}

function Label({ label, hint, children }: { label?: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      {label && <span className="label">{label}</span>}
      {children}
      {hint && <p className="mt-1 text-xs text-zinc-400">{hint}</p>}
    </div>
  );
}

export function TextF({ label, path, hint, ltr, area, placeholder }: { label?: string; path: string | Path; hint?: string; ltr?: boolean; area?: boolean; placeholder?: string }) {
  const { get, set } = useDoc();
  const p = toPath(path);
  const v = String(get(p) ?? "");
  return (
    <Label label={label} hint={hint}>
      {area ? (
        <textarea value={v} onChange={(e) => set(p, e.target.value)} className="input min-h-20" dir={ltr ? "ltr" : undefined} placeholder={placeholder} />
      ) : (
        <input value={v} onChange={(e) => set(p, e.target.value)} className="input" dir={ltr ? "ltr" : undefined} placeholder={placeholder} />
      )}
    </Label>
  );
}

export function NumF({ label, path, hint, min, max, step }: { label?: string; path: string | Path; hint?: string; min?: number; max?: number; step?: number }) {
  const { get, set } = useDoc();
  const p = toPath(path);
  const v = get(p);
  return (
    <Label label={label} hint={hint}>
      <input
        type="number"
        value={v == null || v === "" ? "" : String(v)}
        min={min}
        max={max}
        step={step}
        onChange={(e) => set(p, e.target.value === "" ? null : Number(e.target.value))}
        className="input"
        dir="ltr"
      />
    </Label>
  );
}

export function CheckF({ label, path }: { label: string; path: string | Path }) {
  const { get, set } = useDoc();
  const p = toPath(path);
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={!!get(p)} onChange={(e) => set(p, e.target.checked)} className="size-4 accent-brand-600" />
      {label}
    </label>
  );
}

export function RichF({ label, path, hint, small }: { label?: string; path: string | Path; hint?: string; small?: boolean }) {
  const { get, set } = useDoc();
  const p = toPath(path);
  return (
    <Label label={label} hint={hint}>
      <RichEditor value={String(get(p) ?? "")} onChange={(v) => set(p, v)} small={small} />
    </Label>
  );
}

export function ImageF({ label, path, hint }: { label?: string; path: string | Path; hint?: string }) {
  const { get, set } = useDoc();
  const p = toPath(path);
  return (
    <Label label={label} hint={hint}>
      <ImagePicker value={String(get(p) ?? "")} onChange={(v) => set(p, v)} />
    </Label>
  );
}

// Background shade (color + opacity) used by banners/sections
export function ShadeF({ label, path }: { label: string; path: string }) {
  const { get, set } = useDoc();
  const p = toPath(path);
  const color = String(get([...p, "color"]) ?? "#000000");
  const opacity = Number(get([...p, "opacity"]) ?? 0.5);
  return (
    <Label label={label}>
      <div className="flex items-center gap-3">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(color) ? color : "#000000"} onChange={(e) => set([...p, "color"], e.target.value)} className="h-9 w-12 rounded border border-zinc-300" />
        <input type="range" min={0} max={1} step={0.05} value={opacity} onChange={(e) => set([...p, "opacity"], Number(e.target.value))} className="flex-1 accent-brand-600" />
        <span className="w-10 text-xs text-zinc-500" dir="ltr">{Math.round(opacity * 100)}%</span>
      </div>
    </Label>
  );
}

// Repeater (plan days, characteristics, menus…)
export function ListF({
  label,
  path,
  newItem,
  itemTitle,
  children,
  addLabel = "+ הוספה",
}: {
  label?: string;
  path: string | Path;
  newItem: () => unknown;
  itemTitle?: (item: Doc, i: number) => ReactNode;
  children: (p: Path, i: number) => ReactNode;
  addLabel?: string;
}) {
  const { get, set } = useDoc();
  const p = toPath(path);
  const list = (get(p) as unknown[] | undefined) ?? [];
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    set(p, next);
  };
  return (
    <div className="space-y-2">
      {label && <span className="label">{label}</span>}
      {list.map((item, i) => (
        <div key={i} className="rounded-lg border border-zinc-200 bg-zinc-50/60">
          <div className="flex items-center gap-1 border-b border-zinc-200 px-3 py-1.5">
            <span className="flex-1 truncate text-xs font-semibold text-zinc-600">{itemTitle ? itemTitle(item as Doc, i) : `#${i + 1}`}</span>
            <button type="button" className="btn-ghost btn-sm px-1.5" title="למעלה" onClick={() => move(i, -1)} disabled={i === 0}>
              ↑
            </button>
            <button type="button" className="btn-ghost btn-sm px-1.5" title="למטה" onClick={() => move(i, 1)} disabled={i === list.length - 1}>
              ↓
            </button>
            <button
              type="button"
              className="btn-ghost btn-sm px-1.5 text-red-600"
              title="מחיקה"
              onClick={() => window.confirm("למחוק את הפריט?") && set(p, list.filter((_, k) => k !== i))}
            >
              ✕
            </button>
          </div>
          <div className="space-y-3 p-3">{children([...p, i], i)}</div>
        </div>
      ))}
      <button type="button" className="btn-secondary btn-sm" onClick={() => set(p, [...list, newItem()])}>
        {addLabel}
      </button>
    </div>
  );
}

// Ordered pick-list of trips (related trips, featured on home)
export function TripPickF({ label, path, options, hint }: { label: string; path: string; options: { slug: string; name: string }[]; hint?: string }) {
  const { get, set } = useDoc();
  const p = toPath(path);
  const list = ((get(p) as string[] | undefined) ?? []).filter((s) => typeof s === "string");
  const name = (s: string) => options.find((o) => o.slug === s)?.name ?? s;
  const rest = options.filter((o) => !list.includes(o.slug));
  return (
    <Label label={label} hint={hint}>
      <div className="space-y-1.5">
        {list.map((s, i) => (
          <div key={s} className="flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-sm">
            <span className="w-5 text-xs text-zinc-400">{i + 1}.</span>
            <span className="flex-1 truncate">{name(s)}</span>
            <button type="button" className="btn-ghost btn-sm px-1.5" disabled={i === 0} onClick={() => set(p, swap(list, i, i - 1))}>
              ↑
            </button>
            <button type="button" className="btn-ghost btn-sm px-1.5" disabled={i === list.length - 1} onClick={() => set(p, swap(list, i, i + 1))}>
              ↓
            </button>
            <button type="button" className="btn-ghost btn-sm px-1.5 text-red-600" onClick={() => set(p, list.filter((x) => x !== s))}>
              ✕
            </button>
          </div>
        ))}
        {rest.length > 0 && (
          <select className="input" value="" onChange={(e) => e.target.value && set(p, [...list, e.target.value])}>
            <option value="">+ הוספת טיול…</option>
            {rest.map((o) => (
              <option key={o.slug} value={o.slug}>
                {o.name}
              </option>
            ))}
          </select>
        )}
      </div>
    </Label>
  );
}

const swap = <T,>(a: T[], i: number, j: number) => {
  const n = [...a];
  [n[i], n[j]] = [n[j], n[i]];
  return n;
};

// Checkbox groups bound to an id array (trip categories)
export function TermsF({ path, groups }: { path: string; groups: { key: string; label: string; terms: { id: string; name: string }[] }[] }) {
  const { get, set } = useDoc();
  const p = toPath(path);
  const ids = (get(p) as string[] | undefined) ?? [];
  const toggle = (id: string, on: boolean) => set(p, on ? [...ids, id] : ids.filter((x) => x !== id));
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {groups.map((g) => (
        <div key={g.key}>
          <span className="label">{g.label}</span>
          <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-zinc-200 bg-zinc-50/50 p-2.5">
            {g.terms.length === 0 && <p className="text-xs text-zinc-400">אין ערכים – הוסיפו בעמוד הקטגוריות</p>}
            {g.terms.map((t) => (
              <label key={t.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={ids.includes(t.id)} onChange={(e) => toggle(t.id, e.target.checked)} className="size-4 accent-brand-600" />
                {t.name}
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// Client-side section tabs: all panels stay mounted so nothing is lost when switching
export function SectionTabs({ tabs }: { tabs: { key: string; label: string; content: ReactNode }[] }) {
  const [active, setActive] = useState(tabs[0]?.key);
  return (
    <div>
      <nav className="sticky top-[57px] z-10 -mx-1 mb-4 flex gap-1 overflow-x-auto border-b border-zinc-200 bg-zinc-50/95 px-1 backdrop-blur">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActive(t.key)}
            className={cx(
              "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition",
              active === t.key ? "border-brand-600 text-brand-700" : "border-transparent text-zinc-500 hover:text-zinc-800",
            )}
          >
            {t.label}
          </button>
        ))}
      </nav>
      {tabs.map((t) => (
        <div key={t.key} hidden={active !== t.key} className="space-y-4">
          {t.content}
        </div>
      ))}
    </div>
  );
}

export function Panel({ title, children, hint }: { title: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <section className="card">
      <div className="border-b border-zinc-100 px-4 py-3">
        <h2 className="text-sm font-semibold text-zinc-800">{title}</h2>
        {hint && <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>}
      </div>
      <div className="space-y-4 p-4">{children}</div>
    </section>
  );
}

// Fields that only apply while a switch is on (like ACF conditional logic)
export function ShowIf({ path, children }: { path: string | Path; children: ReactNode }) {
  const { get } = useDoc();
  return get(toPath(path)) ? <>{children}</> : null;
}

// JSON sub-document inside a regular form (posted as one hidden field)
export function DocState({ name, initial, children }: { name: string; initial: Doc; children: ReactNode }) {
  const [doc, setDoc] = useState<Doc>(initial);
  const get = useCallback((p: Path) => getIn(doc, p), [doc]);
  const set = useCallback((p: Path, v: unknown) => setDoc((d) => setIn(d, p, v) as Doc), []);
  return (
    <DocCtx.Provider value={{ get, set }}>
      <input type="hidden" name={name} value={JSON.stringify(doc)} />
      {children}
    </DocCtx.Provider>
  );
}
