import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { LEAD_SOURCES } from "@/lib/constants";
import { Card, Field, PageHeader, Select } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/client";
import { createCustomer } from "../../../actions/customers";

export const metadata = { title: "ליד חדש" };

export default async function NewCustomerPage() {
  const user = await requireUser();
  const [trips, reps] = await Promise.all([
    db.trip.findMany({ where: { active: true }, orderBy: { internalName: "asc" } }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <div className="max-w-3xl">
      <PageHeader title="ליד חדש" subtitle="אם קיים לקוח עם אותו טלפון או מייל – הכרטיס הקיים יעודכן ותיפתח בו פניה" />
      <Card>
        <ActionForm action={createCustomer} className="grid gap-4 sm:grid-cols-2">
          <Field label="שם פרטי *"><input name="firstName" required className="input" /></Field>
          <Field label="שם משפחה"><input name="lastName" className="input" /></Field>
          <Field label="טלפון נייד"><input name="phone" type="tel" className="input" dir="ltr" /></Field>
          <Field label="מייל"><input name="email" type="email" className="input" dir="ltr" /></Field>
          <Field label="ישוב"><input name="city" className="input" /></Field>
          <Field label="מקור הליד"><Select name="source" options={LEAD_SOURCES} defaultValue="PHONE" /></Field>
          <Field label="טיול שמתעניין בו">
            <select name="tripId" className="input" defaultValue="">
              <option value="">—</option>
              {trips.map((t) => <option key={t.id} value={t.id}>{t.internalName}</option>)}
            </select>
          </Field>
          <Field label="נציג מטפל">
            <select name="ownerId" className="input" defaultValue={user.id}>
              <option value="auto">חלוקה אוטומטית (סבב)</option>
              {reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
          <Field label="פרטי מקור (קמפיין, מודעה…)" className="sm:col-span-2"><input name="sourceDetail" className="input" /></Field>
          <Field label="הודעה / הערה" className="sm:col-span-2"><textarea name="message" className="input" /></Field>
          <div className="space-y-2 sm:col-span-2">
            <div className="label">הרשאות דיוור</div>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" name="consentWhatsapp" className="size-4 accent-brand-600" /> ווצאפ</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="consentSms" className="size-4 accent-brand-600" /> SMS</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="consentEmail" className="size-4 accent-brand-600" /> מייל</label>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sendWelcome" className="size-4 accent-brand-600" /> שליחת הודעת "קיבלנו את פנייתך" ותזכורת שאלון אוטומטית</label>
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <SubmitButton>יצירת ליד</SubmitButton>
          </div>
        </ActionForm>
      </Card>
    </div>
  );
}
