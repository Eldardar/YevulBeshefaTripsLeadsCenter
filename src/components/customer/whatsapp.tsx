"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ActionForm, SubmitButton } from "../client";
import { Icon } from "../icons";
import type { ActionState } from "@/lib/action";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

const Ctx = createContext<{ open: boolean; toggle: () => void } | null>(null);

/** Shares the open/closed state between the header button and the panel below it. */
export function WaPanelProvider({ initialOpen, children }: { initialOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(!!initialOpen);
  return <Ctx.Provider value={{ open, toggle: () => setOpen((v) => !v) }}>{children}</Ctx.Provider>;
}

export function WaToggle({ unread }: { unread?: number }) {
  const ctx = useContext(Ctx)!;
  return (
    <button type="button" onClick={ctx.toggle} aria-expanded={ctx.open} aria-controls="wa-panel" className={ctx.open ? "btn-primary" : "btn-secondary"}>
      <Icon name="message" /> ווצאפ
      {!!unread && !ctx.open && <span className="rounded-full bg-emerald-600 px-1.5 text-[10px] leading-4 text-white">{unread}</span>}
      <span className={`text-xs transition-transform ${ctx.open ? "rotate-180" : ""}`}>▾</span>
    </button>
  );
}

/** The collapsible itself. While open, re-fetches the conversation so new messages show up live. */
export function WaCollapse({ children, refreshSeconds = 8 }: { children: ReactNode; refreshSeconds?: number }) {
  const ctx = useContext(Ctx)!;
  const router = useRouter();
  useEffect(() => {
    if (!ctx.open) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, refreshSeconds * 1000);
    return () => clearInterval(t);
  }, [ctx.open, router, refreshSeconds]);
  if (!ctx.open) return null;
  return (
    <div id="wa-panel" className="card overflow-hidden">
      <div className="flex items-center gap-2 border-b border-zinc-100 bg-emerald-50 px-4 py-2">
        <Icon name="message" className="size-4 text-emerald-700" />
        <span className="font-semibold text-emerald-900">שיחת ווצאפ</span>
        <button type="button" onClick={ctx.toggle} className="btn-ghost btn-sm ms-auto" aria-label="סגירת חלונית ווצאפ">✕</button>
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
}

/** Chat scroller that sticks to the newest message unless the rep scrolled up to read history. */
export function ChatScroll({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useLayoutEffect(() => {
    if (stick.current && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  });
  return (
    <div
      ref={ref}
      className={className}
      onScroll={(e) => {
        const el = e.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      }}
    >
      {children}
    </div>
  );
}

export type WaTemplateOption = { name: string; language: string; category: string; body: string; paramCount: number; supported: boolean };

/** Outside the 24h window WhatsApp only accepts approved templates. */
export function WaTemplateSender({ action, customerId, templates, firstName }: { action: Action; customerId: string; templates: WaTemplateOption[]; firstName: string }) {
  const usable = templates.filter((t) => t.supported);
  const [key, setKey] = useState("");
  const tpl = usable.find((t) => `${t.name}|${t.language}` === key);
  const [params, setParams] = useState<string[]>([]);
  const pick = (k: string) => {
    setKey(k);
    const t = usable.find((x) => `${x.name}|${x.language}` === k);
    setParams(t ? Array.from({ length: t.paramCount }, (_, i) => (i === 0 ? firstName : "")) : []);
  };
  const preview = tpl ? tpl.body.replace(/\{\{(\d+)\}\}/g, (m, n) => params[Number(n) - 1] || m) : "";
  return (
    <ActionForm action={action} onDone={() => pick("")} className="space-y-2">
      <input type="hidden" name="customerId" value={customerId} />
      <input type="hidden" name="name" value={tpl?.name ?? ""} />
      <input type="hidden" name="language" value={tpl?.language ?? ""} />
      <select className="input" value={key} onChange={(e) => pick(e.target.value)} required>
        <option value="" disabled>בחירת תבנית מאושרת…</option>
        {usable.map((t) => (
          <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>
            {t.name} · {t.language} · {t.category === "MARKETING" ? "שיווקית" : t.category === "UTILITY" ? "שירות" : t.category}
          </option>
        ))}
      </select>
      {templates.length > usable.length && (
        <p className="text-[11px] text-zinc-400">{templates.length - usable.length} תבניות עם כותרת מדיה / כפתור דינמי / משתנים בשם אינן נתמכות כאן עדיין.</p>
      )}
      {tpl && (
        <>
          {params.map((v, i) => (
            <input
              key={i}
              name="params"
              className="input"
              placeholder={`ערך עבור {{${i + 1}}}`}
              value={v}
              required
              onChange={(e) => setParams((p) => p.map((x, j) => (j === i ? e.target.value : x)))}
            />
          ))}
          <div className="whitespace-pre-wrap rounded-xl bg-emerald-50 px-3 py-2 text-sm ring-1 ring-emerald-100">{preview}</div>
          <div className="flex justify-end">
            <SubmitButton pendingText="שולח…">שליחת תבנית</SubmitButton>
          </div>
        </>
      )}
    </ActionForm>
  );
}
