import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/client";
import { answerConnector } from "@/app/actions/connector";
import { OAuthError, parseAuthorize, type AuthorizeRequest } from "@/lib/services/oauth";

export const metadata = { title: "חיבור ל-Claude" };

const PARAMS = ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "scope", "state", "resource"];

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 via-white to-amber-50 p-4">
      <div className="card w-full max-w-md space-y-4 p-6 text-sm">
        <h1 className="text-xl font-bold text-brand-900">{title}</h1>
        {children}
      </div>
    </main>
  );
}

/** Approval screen of the read-only Claude connector. */
export default async function Authorize({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const key of PARAMS) {
    const value = raw[key];
    if (typeof value === "string") params.set(key, value);
  }

  let request: AuthorizeRequest;
  try {
    request = await parseAuthorize(params);
  } catch (e) {
    if (!(e instanceof OAuthError)) throw e;
    return <Shell title="לא ניתן לחבר"><p className="text-red-700">{e.message}</p></Shell>;
  }

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/oauth/authorize?${params}`)}`);
  if (user.role !== "ADMIN") return <Shell title="לא ניתן לחבר"><p className="text-red-700">רק מנהלים יכולים לחבר את Claude למערכת.</p></Shell>;

  return (
    <Shell title={`חיבור ${request.client.name}`}>
      <p>
        <strong>{request.client.name}</strong> מבקש גישת <strong>קריאה בלבד</strong> ל-CRM בשם {user.name}: לקוחות ופרטי קשר, לידים, היסטוריית הודעות ושיחות, תזכורות, הזמנות ותשלומים, ותאריכי טיול.
      </p>
      <p className="text-zinc-600">המחבר אינו יכול לשנות, למחוק או לשלוח דבר. פרטי דרכון, מידע רפואי ומסמכים אינם נמסרים מכרטיס הלקוח.</p>
      <p className="text-zinc-600">לאחר האישור תועברו אל <span dir="ltr" className="font-medium">{new URL(request.redirectUri).host}</span>. יש לאשר רק אם התחלתם את החיבור בעצמכם.</p>
      <div className="flex gap-2">
        <ActionForm action={answerConnector}>
          <input type="hidden" name="request" value={params.toString()} />
          <input type="hidden" name="decision" value="approve" />
          <SubmitButton>אישור</SubmitButton>
        </ActionForm>
        <ActionForm action={answerConnector}>
          <input type="hidden" name="request" value={params.toString()} />
          <input type="hidden" name="decision" value="deny" />
          <SubmitButton className="btn-secondary">ביטול</SubmitButton>
        </ActionForm>
      </div>
    </Shell>
  );
}
