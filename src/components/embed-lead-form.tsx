"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { submitWebsiteLead } from "@/app/actions/embed";

type Props = { trip: string | null; page: string | null; showEmail: boolean; accent: string; text: string };

function Submit({ accent }: { accent: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="h-11 shrink-0 rounded-md px-6 text-base font-bold text-black transition hover:brightness-95 disabled:opacity-60"
      style={{ background: accent }}
    >
      {pending ? "שולח…" : "שליחה"}
    </button>
  );
}

export function EmbedLeadForm({ trip, page, showEmail, accent, text }: Props) {
  const [state, action] = useActionState(submitWebsiteLead, null);
  const [startedAt] = useState(() => Date.now());
  const field = "h-11 w-full min-w-0 rounded-md border-0 bg-white px-3 text-base text-zinc-900 outline-none placeholder:text-zinc-500 focus:ring-2";

  if (state?.ok) {
    return (
      <p className="py-6 text-center text-lg font-semibold" style={{ color: text }} role="status">
        {state.message}
      </p>
    );
  }

  return (
    <form action={action} className="space-y-2.5" style={{ color: text }}>
      <input type="hidden" name="trip" value={trip ?? ""} />
      <input type="hidden" name="page" value={page ?? ""} />
      <input type="hidden" name="t" value={startedAt} />
      {/* Honeypot: hidden from people, filled by bots */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />

      <div className="grid grid-cols-2 gap-2.5 max-[380px]:grid-cols-1">
        <input name="firstName" required autoComplete="given-name" placeholder="שם פרטי" aria-label="שם פרטי" className={field} />
        <input name="lastName" autoComplete="family-name" placeholder="שם משפחה" aria-label="שם משפחה" className={field} />
        <input name="phone" required type="tel" inputMode="tel" autoComplete="tel" dir="rtl" placeholder="טלפון נייד" aria-label="טלפון נייד" className={field} />
        {showEmail ? (
          <input name="email" type="email" autoComplete="email" dir="rtl" placeholder="דוא״ל" aria-label="דוא״ל" className={field} />
        ) : (
          <Submit accent={accent} />
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="consent" className="size-4 accent-current" />
          אני מאשר/ת קבלת מידע ועדכונים על טיולים
        </label>
        {showEmail && <Submit accent={accent} />}
      </div>
      {state?.error && (
        <p className="rounded-md bg-white/90 px-3 py-1.5 text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
