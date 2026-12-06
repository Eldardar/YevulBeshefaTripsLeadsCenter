import { requireUser } from "@/lib/auth";
import { Card, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/client";
import { changePassword } from "@/app/actions/session";

export const metadata = { title: "החשבון שלי" };

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <div className="max-w-md">
      <PageHeader title="החשבון שלי" subtitle={user.email} />
      <Card title="שינוי סיסמה">
        <ActionForm action={changePassword} className="space-y-3" resetOnSuccess showSuccess>
          <Field label="סיסמה נוכחית"><input type="password" name="current" className="input" dir="ltr" autoComplete="current-password" required /></Field>
          <Field label="סיסמה חדשה (8 תווים לפחות)"><input type="password" name="next" className="input" dir="ltr" autoComplete="new-password" required /></Field>
          <div className="flex justify-end"><SubmitButton>עדכון סיסמה</SubmitButton></div>
        </ActionForm>
      </Card>
    </div>
  );
}
