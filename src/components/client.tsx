"use client";

import { createContext, useActionState, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import type { ActionState } from "@/lib/action";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

export function SubmitButton({ children, className = "btn-primary", pendingText, confirm }: { children: ReactNode; className?: string; pendingText?: string; confirm?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      disabled={pending}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {pending ? pendingText ?? "שומר…" : children}
    </button>
  );
}

export function ActionForm({
  action,
  children,
  className,
  onDone,
  resetOnSuccess,
  showSuccess,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  onDone?: () => void;
  resetOnSuccess?: boolean;
  showSuccess?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) {
      if (resetOnSuccess) ref.current?.reset();
      onDone?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.at]);
  return (
    <form ref={ref} action={formAction} className={className}>
      {children}
      {state?.error && <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {showSuccess && state?.ok && state.message && <p className="mt-2 rounded-md bg-brand-50 px-3 py-2 text-sm text-brand-800">{state.message}</p>}
    </form>
  );
}

const ModalCloseContext = createContext<(() => void) | null>(null);

// Lets forms inside a Modal close it after a successful submit
export function useModalClose() {
  return useContext(ModalCloseContext);
}

export function Modal({
  trigger,
  title,
  children,
  triggerClass = "btn-secondary",
  wide,
}: {
  trigger: ReactNode;
  title: ReactNode;
  children: ReactNode;
  triggerClass?: string;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => {
    ref.current?.close();
    setOpen(false);
  };
  return (
    <>
      <button
        type="button"
        className={triggerClass}
        onClick={() => {
          setOpen(true);
          requestAnimationFrame(() => ref.current?.showModal());
        }}
      >
        {trigger}
      </button>
      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        className={`m-auto w-[calc(100%-2rem)] rounded-2xl p-0 shadow-2xl ${wide ? "max-w-3xl" : "max-w-lg"}`}
        dir="rtl"
      >
        {open && (
          <ModalCloseContext.Provider value={close}>
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
              <h3 className="text-base font-semibold">{title}</h3>
              <button type="button" onClick={close} className="btn-ghost btn-sm text-lg leading-none" aria-label="סגירה">
                ×
              </button>
            </div>
            <div className="max-h-[75vh] overflow-y-auto px-5 py-4">{children}</div>
          </ModalCloseContext.Provider>
        )}
      </dialog>
    </>
  );
}

function ModalFormBody({ action, children, submitText }: { action: Action; children: ReactNode; submitText: string }) {
  const close = useModalClose();
  return (
    <ActionForm action={action} onDone={() => close?.()} className="space-y-3">
      {children}
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" className="btn-ghost" onClick={() => close?.()}>
          ביטול
        </button>
        <SubmitButton>{submitText}</SubmitButton>
      </div>
    </ActionForm>
  );
}

// Renders an ActionForm inside a Modal and closes it on success.
export function ModalForm({
  trigger,
  title,
  action,
  children,
  submitText = "שמירה",
  triggerClass,
  wide,
}: {
  trigger: ReactNode;
  title: ReactNode;
  action: Action;
  children: ReactNode;
  submitText?: string;
  triggerClass?: string;
  wide?: boolean;
}) {
  return (
    <Modal trigger={trigger} title={title} triggerClass={triggerClass} wide={wide}>
      <ModalFormBody action={action} submitText={submitText}>
        {children}
      </ModalFormBody>
    </Modal>
  );
}

// Inline single-button form (e.g. "סמן כבוצע")
export function ActionButton({
  action,
  fields,
  children,
  className = "btn-secondary btn-sm",
  confirm,
}: {
  action: Action;
  fields: Record<string, string>;
  children: ReactNode;
  className?: string;
  confirm?: string;
}) {
  return (
    <ActionForm action={action} className="inline">
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <SubmitButton className={className} pendingText="…" confirm={confirm}>
        {children}
      </SubmitButton>
    </ActionForm>
  );
}

export function AutoSubmitSelect({ action, name, value, options, hidden, className }: { action: Action; name: string; value: string; options: { key: string; label: string; group?: string }[]; hidden: Record<string, string>; className?: string }) {
  const [state, formAction] = useActionState(action, null);
  const groups = [...new Set(options.map((o) => o.group ?? ""))];
  return (
    <form action={formAction}>
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <select name={name} defaultValue={value} className={className ?? "input"} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        {groups.map((g) =>
          g ? (
            <optgroup key={g} label={g}>
              {options.filter((o) => o.group === g).map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </optgroup>
          ) : (
            options.filter((o) => !o.group).map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))
          ),
        )}
      </select>
      {state?.error && <p className="mt-1 text-xs text-red-600">{state.error}</p>}
    </form>
  );
}

export function Heartbeat() {
  useEffect(() => {
    const ping = () => fetch("/api/heartbeat", { method: "POST" }).catch(() => {});
    ping();
    const t = setInterval(ping, 30_000);
    return () => clearInterval(t);
  }, []);
  return null;
}

export function RefreshEvery({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}

export function CopyButton({ text, label = "העתקה" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn-secondary btn-sm"
      onClick={() => {
        navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "הועתק ✓" : label}
    </button>
  );
}
