import { requireUser } from "@/lib/auth";
import { Card, Field, PageHeader } from "@/components/ui";
import { ActionForm, CopyButton, SubmitButton } from "@/components/client";
import { changePassword, disconnectConnector } from "@/app/actions/session";
import { listConnections } from "@/lib/services/oauth";
import { MCP_PATH, originOf } from "@/lib/oauth-http";
import { formatDateTime } from "@/lib/time";
import { headers } from "next/headers";

export const metadata = { title: "החשבון שלי" };

export default async function AccountPage() {
  const user = await requireUser();
  const admin = user.role === "ADMIN";
  const connections = admin ? await listConnections(user.id) : [];
  const connectorUrl = `${originOf(await headers())}${MCP_PATH}`;
  return (
    <div className="max-w-md space-y-4">
      <PageHeader title="החשבון שלי" subtitle={user.email} />
      <Card title="שינוי סיסמה">
        <ActionForm action={changePassword} className="space-y-3" resetOnSuccess showSuccess>
          <Field label="סיסמה נוכחית"><input type="password" name="current" className="input" dir="ltr" autoComplete="current-password" required /></Field>
          <Field label="סיסמה חדשה (8 תווים לפחות)"><input type="password" name="next" className="input" dir="ltr" autoComplete="new-password" required /></Field>
          <div className="flex justify-end"><SubmitButton>עדכון סיסמה</SubmitButton></div>
        </ActionForm>
      </Card>
      {admin && (
        <Card title="חיבור ל-Claude">
          <div className="space-y-3 text-sm">
            <p className="text-zinc-600">קריאה בלבד: Claude יכול לראות לקוחות, לידים, תזכורות, הזמנות ותאריכי טיול, ולא יכול לשנות או לשלוח דבר. מוסיפים ב-Claude מחבר מותאם אישית (custom connector) עם הכתובת:</p>
            <div className="flex items-center gap-2">
              <code dir="ltr" className="min-w-0 flex-1 break-all rounded-lg bg-zinc-100 p-2 text-xs">{connectorUrl}</code>
              <CopyButton text={connectorUrl} />
            </div>
            {connections.map((c) => (
              <ActionForm key={c.clientId} action={disconnectConnector} className="flex items-center gap-2 border-t border-zinc-100 pt-3">
                <input type="hidden" name="clientId" value={c.clientId} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{c.name}</div>
                  <div className="text-xs text-zinc-500">התחברות אחרונה: {formatDateTime(c.lastAt)}</div>
                </div>
                <SubmitButton className="btn-secondary btn-sm">ניתוק</SubmitButton>
              </ActionForm>
            ))}
            <p className="text-xs text-zinc-500">שינוי סיסמה מנתק את כל החיבורים.</p>
          </div>
        </Card>
      )}
    </div>
  );
}
