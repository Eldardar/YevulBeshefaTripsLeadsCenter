import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/client";
import { login } from "@/app/actions/session";
import { safeNext } from "@/lib/services/oauth";

export const metadata = { title: "התחברות" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  const target = safeNext(next);
  if (await getCurrentUser()) redirect(target);
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 via-white to-amber-50 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex size-14 items-center justify-center rounded-2xl bg-brand-600 text-2xl text-white shadow-lg">⛰</div>
          <h1 className="text-3xl font-extrabold text-brand-900">טיולים בשפע</h1>
          <p className="mt-1 text-sm text-zinc-500">מערכת ניהול לידים, פניות והזמנות</p>
        </div>
        <ActionForm action={login} className="card space-y-4 p-6">
          {target !== "/" && <input type="hidden" name="next" value={target} />}
          <div>
            <label className="label" htmlFor="email">מייל</label>
            <input id="email" name="email" type="email" required autoComplete="username" className="input" dir="ltr" />
          </div>
          <div>
            <label className="label" htmlFor="password">סיסמה</label>
            <input id="password" name="password" type="password" required autoComplete="current-password" className="input" dir="ltr" />
          </div>
          <SubmitButton className="btn-primary w-full" pendingText="מתחבר…">
            התחברות
          </SubmitButton>
        </ActionForm>
      </div>
    </main>
  );
}
