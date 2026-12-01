import { db } from "@/lib/db";
import { whatsappCloudEnabled } from "@/lib/messaging/whatsapp-cloud";
import { requireAdmin } from "@/lib/auth";
import { CHANNELS, DESTINATIONS, ROLES, labelOf } from "@/lib/constants";
import { getSettings } from "@/lib/settings";
import { PLACEHOLDERS } from "@/lib/templates";
import { formatDateTime } from "@/lib/time";
import { formatPhone } from "@/lib/phone";
import { Badge, Card, CheckGroup, Field, PageHeader, Select, TabLinks } from "@/components/ui";
import { ActionForm, CopyButton, ModalForm, SubmitButton } from "@/components/client";
import { saveGeneralSettings, saveUser } from "../../actions/admin";

export const metadata = { title: "הגדרות" };

const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];

type U = { id: string; name: string; email: string; phone: string | null; role: string; active: boolean; receivesLeads: boolean; specialties: string[] };

function UserFields({ u }: { u?: U }) {
  return (
    <>
      {u && <input type="hidden" name="id" value={u.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="שם"><input name="name" defaultValue={u?.name} className="input" required /></Field>
        <Field label="מייל (שם משתמש)"><input name="email" type="email" defaultValue={u?.email} className="input" dir="ltr" required /></Field>
        <Field label="טלפון"><input name="phone" defaultValue={u?.phone ?? ""} className="input" dir="ltr" /></Field>
        <Field label="תפקיד"><Select name="role" options={ROLES} defaultValue={u?.role ?? "SALES"} /></Field>
        <Field label={u ? "סיסמה חדשה (ריק = ללא שינוי)" : "סיסמה ראשונית"}><input name="password" type="password" className="input" dir="ltr" autoComplete="new-password" /></Field>
        <Field label="פעיל"><select name="active" defaultValue={u?.active === false ? "no" : "yes"} className="input"><option value="yes">כן</option><option value="no">לא (חסום כניסה)</option></select></Field>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="receivesLeads" defaultChecked={u?.receivesLeads ?? true} className="size-4 accent-brand-600" /> מקבל/ת לידים חדשים בחלוקה האוטומטית (סבב)</label>
      <Field label="התמחות ביעדים (לניתוב שיחות עתידי)"><CheckGroup name="specialties" options={DESTINATIONS} values={u?.specialties} columns={3} /></Field>
    </>
  );
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireAdmin();
  const tab = (await searchParams).tab ?? "users";
  const s = await getSettings();
  const users = tab === "users" ? await db.user.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] }) : [];
  const logs = tab === "integrations" ? await db.webhookLog.findMany({ orderBy: { createdAt: "desc" }, take: 30 }) : [];
  const base = process.env.APP_URL ?? "";

  return (
    <div>
      <PageHeader title="הגדרות" />
      <div className="mb-4">
        <TabLinks active={tab} tabs={[
          { key: "users", label: "משתמשים והרשאות", href: "/settings?tab=users" },
          { key: "general", label: "שעות עבודה ואוטומציות", href: "/settings?tab=general" },
          { key: "integrations", label: "חיבורים (Webhooks)", href: "/settings?tab=integrations" },
        ]} />
      </div>

      {tab === "users" && (
        <Card title="משתמשים" actions={<ModalForm trigger="+ משתמש חדש" triggerClass="btn-primary btn-sm" title="משתמש חדש" action={saveUser} wide><UserFields /></ModalForm>} bodyClass="p-0">
          <table className="table">
            <thead><tr><th>שם</th><th>מייל</th><th>תפקיד</th><th>לידים בסבב</th><th>התמחות</th><th>סטטוס</th><th></th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="font-medium">{u.name}</td>
                  <td dir="ltr" className="text-right">{u.email}</td>
                  <td>{labelOf(ROLES, u.role)}</td>
                  <td>{u.receivesLeads ? "✓" : "—"}</td>
                  <td className="text-xs">{u.specialties.map((x) => labelOf(DESTINATIONS, x)).join(", ")}</td>
                  <td>{u.active ? <Badge color="emerald">פעיל</Badge> : <Badge color="red">לא פעיל</Badge>}</td>
                  <td><ModalForm trigger="עריכה" triggerClass="btn-ghost btn-sm" title={`עריכת ${u.name}`} action={saveUser} wide><UserFields u={u} /></ModalForm></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="p-3 text-xs text-zinc-500">מנהלים רואים את כל המערכת כולל לוח בקרה והגדרות. נציגי מכירות רואים את כל הלקוחות, והדשבורד שלהם מציג את הלידים והתזכורות שלהם.</p>
        </Card>
      )}

      {tab === "general" && (
        <ActionForm action={saveGeneralSettings} className="space-y-4" showSuccess>
          <Card title="כללי ושעות עבודה">
            <div className="grid gap-3 md:grid-cols-4">
              <Field label="שם החברה"><input name="companyName" defaultValue={s.companyName} className="input" /></Field>
              <Field label="תחילת יום עבודה"><input type="time" name="workStart" defaultValue={s.workHours.start} className="input" /></Field>
              <Field label="סוף יום עבודה"><input type="time" name="workEnd" defaultValue={s.workHours.end} className="input" /></Field>
              <Field label="סוף יום שישי (ריק = לא עובדים)"><input type="time" name="fridayEnd" defaultValue={s.workHours.fridayEnd ?? ""} className="input" /></Field>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-4">
              <Field label="מספר הווצאפ של החברה"><input name="whatsappNumber" defaultValue={formatPhone(s.whatsappNumber)} placeholder="053-1234567" className="input" dir="ltr" inputMode="tel" /></Field>
            </div>
            <div className="mt-3"><Field label="ימי עבודה"><CheckGroup name="workDays" options={DAYS.map((d, i) => ({ key: String(i), label: d }))} values={s.workHours.days.map(String)} columns={3} /></Field></div>
            <div className="mt-3"><Field label="חגים / תאריכים ללא שליחות ותזכורות (YYYY-MM-DD, מופרדים בפסיק)"><textarea name="blockedDates" defaultValue={s.blockedDates.join(", ")} className="input" dir="ltr" /></Field></div>
          </Card>
          <Card title="פולואפ אוטומטי">
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="ניסיון נוסף אחרי שיחה שלא נענתה (דקות)"><input name="followupDelayMinutes" defaultValue={s.followupDelayMinutes} className="input" inputMode="numeric" /></Field>
              <Field label="חזרה לשיחה נכנסת שלא נענתה (דקות)"><input name="missedCallFollowupMinutes" defaultValue={s.missedCallFollowupMinutes} className="input" inputMode="numeric" /></Field>
              <Field label="פניה נחשבת פעילה (ימים)"><input name="inquiryActiveDays" defaultValue={s.inquiryActiveDays} className="input" inputMode="numeric" /></Field>
            </div>
          </Card>
          <Card title="מסע לקוח – הודעות אוטומטיות לליד חדש">
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="קישור לשאלון (Fillout)"><input name="questionnaireUrl" defaultValue={s.questionnaireUrl} className="input" dir="ltr" /></Field>
              <Field label="קישור לקביעת שיחה (Calendly)"><input name="calendlyUrl" defaultValue={s.calendlyUrl} className="input" dir="ltr" /></Field>
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-3">
              <div className="space-y-2 rounded-lg border border-zinc-200 p-3">
                <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="welcomeEnabled" defaultChecked={s.welcomeMessage.enabled} className="size-4 accent-brand-600" /> הודעת "קיבלנו את פנייתך"</label>
                <Select name="welcomeChannel" options={CHANNELS} defaultValue={s.welcomeMessage.channel} />
                <textarea name="welcomeBody" defaultValue={s.welcomeMessage.body} className="input min-h-32" />
              </div>
              <div className="space-y-2 rounded-lg border border-zinc-200 p-3">
                <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="tdEnabled" defaultChecked={s.tripDetailsMessage.enabled} className="size-4 accent-brand-600" /> פרטי הטיול לליד מטופס באתר</label>
                <Select name="tdChannel" options={CHANNELS} defaultValue={s.tripDetailsMessage.channel} />
                <p className="text-xs text-zinc-500">נוסח ההודעה נקבע בכל טיול (עמוד הטיול ← עריכת טיול). נשלח פעם אחת ביום לכל לקוח וטיול, רק לטיולים שהוגדר להם נוסח.</p>
              </div>
              <div className="space-y-2 rounded-lg border border-zinc-200 p-3">
                <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="qrEnabled" defaultChecked={s.questionnaireReminder.enabled} className="size-4 accent-brand-600" /> תזכורת שאלון למחרת (אם לא מולא)</label>
                <div className="flex gap-2"><Select name="qrChannel" options={CHANNELS} defaultValue={s.questionnaireReminder.channel} /><input name="qrHour" defaultValue={s.questionnaireReminder.hour} className="input w-20" inputMode="numeric" title="שעה" /></div>
                <textarea name="qrBody" defaultValue={s.questionnaireReminder.body} className="input min-h-32" />
                <p className="text-xs text-zinc-500">לא נשלח בשבת ובחגים.</p>
              </div>
              <div className="space-y-2 rounded-lg border border-zinc-200 p-3">
                <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="mcEnabled" defaultChecked={s.missedCallAutoReply.enabled} className="size-4 accent-brand-600" /> מענה אוטומטי לשיחה שלא נענתה</label>
                <Select name="mcChannel" options={CHANNELS} defaultValue={s.missedCallAutoReply.channel} />
                <textarea name="mcBody" defaultValue={s.missedCallAutoReply.body} className="input min-h-32" />
              </div>
            </div>
            <p className="mt-2 text-xs text-zinc-500">משתנים: {PLACEHOLDERS.map((p) => <code key={p.key} className="me-1 rounded bg-zinc-100 px-1">{`{{${p.key}}}`}</code>)}</p>
          </Card>
          <div className="flex justify-end"><SubmitButton>שמירת הגדרות</SubmitButton></div>
        </ActionForm>
      )}

      {tab === "integrations" && (
        <div className="space-y-4">
          <Card title="כתובות Webhook">
            <p className="mb-3 text-sm text-zinc-600">
              כל הבקשות דורשות את המפתח <code className="rounded bg-zinc-100 px-1">WEBHOOK_API_KEY</code> בכותרת <code className="rounded bg-zinc-100 px-1">x-api-key</code> (או בפרמטר <code className="rounded bg-zinc-100 px-1">?key=</code> לשירותים שלא תומכים בכותרות). המפתח מוגדר במשתני הסביבה של השרת.
              ספק ההודעות הנוכחי: <Badge color={process.env.MESSAGING_PROVIDER && process.env.MESSAGING_PROVIDER !== "sandbox" ? "emerald" : "amber"}>{process.env.MESSAGING_PROVIDER ?? "sandbox"}</Badge>
              {" "}ווצאפ: <Badge color={whatsappCloudEnabled() ? "emerald" : "amber"}>{whatsappCloudEnabled() ? "WhatsApp Cloud API" : "לא מחובר (סנדבוקס)"}</Badge>
            </p>
            <table className="table">
              <thead><tr><th>נתיב</th><th>שימוש</th><th></th></tr></thead>
              <tbody>
                {[
                  ["/api/webhooks/lead", "ליד חדש: טופס לידים באתר, פייסבוק (דרך Make/Zapier), טופס פניה, בוטים"],
                  ["/api/webhooks/questionnaire", "שאלון אבחון ומיון (Fillout / גוגל / בוט ווצאפ) – מעדכן את אפיון הלקוח"],
                  ["/api/webhooks/calendly", "קביעת / ביטול שיחה בקלנדלי – יוצר תזכורת לנציג"],
                  ["/api/webhooks/order", "הזמנה ותשלום מהאתר – יוצר הזמנה, מעדכן מקומות פנויים ורשימות"],
                  ["/api/webhooks/woocommerce", "ווקומרס (Order created / updated) – לקוח, הזמנה וסטטוס תשלום. מאומת בחתימה עם WOOCOMMERCE_WEBHOOK_SECRET ולא ב-x-api-key"],
                  ["/embed/lead?trip=<שם הטיול>", "טופס השארת פרטים להטמעה באתר (iframe) – ליד חדש עם שיוך לטיול"],
                  ["/api/webhooks/product", "תאריך טיול חדש באתר – יוצר מוצר חדש"],
                  ["/api/webhooks/call", "מרכזיה: שיחה שלא נענתה (מענה אוטומטי + תזכורת) / שיחה שהסתיימה (תיעוד + הקלטה)"],
                  ["/api/webhooks/message", "הודעה נכנסת: ווצאפ / SMS / מייל / מוקד השארת הודעה"],
                  ["/api/webhooks/whatsapp", "WhatsApp Cloud API (Meta): הודעות נכנסות, סטטוס מסירה/קריאה והודעות מאפליקציית ה-Business. מוגדר באפליקציית Meta עם WHATSAPP_VERIFY_TOKEN – ללא x-api-key"],
                  ["/api/cron", "הפעלת מתזמן ההודעות חיצונית (כותרת x-cron-secret)"],
                ].map(([path, desc]) => (
                  <tr key={path}>
                    <td dir="ltr" className="text-right font-mono text-xs">{base}{path}</td>
                    <td className="text-sm">{desc}</td>
                    <td><CopyButton text={`${base}${path}`} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-zinc-500">פירוט מבנה הבקשות לכל נתיב נמצא בקובץ README.md של הפרויקט.</p>
          </Card>
          <Card title="יומן webhooks אחרונים" bodyClass="p-0">
            <table className="table">
              <thead><tr><th>זמן</th><th>נתיב</th><th>סטטוס</th><th>שגיאה</th></tr></thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap text-xs">{formatDateTime(l.createdAt)}</td>
                    <td>{l.endpoint}</td>
                    <td>{l.ok ? <Badge color="emerald">OK</Badge> : <Badge color="red">שגיאה</Badge>}</td>
                    <td className="text-xs text-red-600">{l.error}</td>
                  </tr>
                ))}
                {logs.length === 0 && <tr><td colSpan={4} className="text-center text-sm text-zinc-500">אין עדיין קריאות</td></tr>}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </div>
  );
}
