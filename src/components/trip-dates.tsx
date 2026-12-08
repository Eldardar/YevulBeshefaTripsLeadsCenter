"use client";

import type { ReactNode } from "react";
import { DEPARTURE_STATUSES } from "@/lib/constants";
import { toDateInput } from "@/lib/time";
import { defaultCheckout, parseAgreements, parseCheckout } from "@/lib/checkout";
import { Field, Select } from "./ui";
import { CheckF, DocState, ImageF, ListF, NumF, RichF, ShowIf, TextF } from "./website-admin";

export type DepartureForForm = {
  id: string;
  startDate: Date;
  endDate: Date | null;
  capacity: number;
  price: number;
  status: string;
  showOnSite: boolean;
  guideName: string | null;
  guideNote: string | null;
  singleSupplement: number | null;
  currency: string;
  siteStatus: string | null;
  registerUrl: string | null;
  checkout: unknown;
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-lg border border-zinc-200 p-3">
      <legend className="px-1 text-sm font-semibold text-zinc-700">{title}</legend>
      {children}
    </fieldset>
  );
}

function FlightFields({ path, title }: { path: string; title: string }) {
  return (
    <div className="space-y-2 rounded-md bg-zinc-50 p-2.5">
      <div className="text-xs font-semibold text-zinc-600">{title}</div>
      <div className="grid gap-2 sm:grid-cols-2">
        <TextF label="חברת תעופה / שם הטיסה" path={`${path}.name`} />
        <TextF label="מספר טיסה" path={`${path}.number`} ltr />
        <TextF label="שעת המראה" path={`${path}.time`} ltr placeholder="03/10/2027 07:30" />
        <TextF label="שעת נחיתה" path={`${path}.landing`} ltr />
      </div>
      <ImageF label="לוגו / תמונה" path={`${path}.image`} />
    </div>
  );
}

// A trip date ("מוצר"): dates, places, price, what the website's dates table shows, and how the
// online registration form behaves for it (the WordPress "Trip Dates" fields)
export function DepartureFields({ tripId, dep }: { tripId: string; dep?: DepartureForForm }) {
  const checkout = dep ? parseCheckout(dep.checkout, dep.singleSupplement) : defaultCheckout();
  return (
    <div className="space-y-4">
      <input type="hidden" name="tripId" value={tripId} />
      {dep && <input type="hidden" name="id" value={dep.id} />}
      <DocState name="checkout" initial={checkout as unknown as Record<string, unknown>}>
        <Section title="תאריך ומקומות">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="תאריך יציאה *"><input type="date" name="startDate" defaultValue={toDateInput(dep?.startDate)} className="input" required /></Field>
            <Field label="תאריך חזרה"><input type="date" name="endDate" defaultValue={toDateInput(dep?.endDate)} className="input" /></Field>
            <Field label="מלאי (מספר מקומות)"><input type="number" name="capacity" defaultValue={dep?.capacity ?? 20} className="input" /></Field>
            {dep && <Field label="סטטוס"><Select name="status" options={DEPARTURE_STATUSES.filter((s) => s.key !== "COMPLETED" && s.key !== "SOLD_OUT")} defaultValue={dep.status === "SOLD_OUT" ? "OPEN" : dep.status} /></Field>}
          </div>
        </Section>

        <Section title="מחיר ומדריך">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="מחיר לאדם בחדר זוגי"><input name="price" defaultValue={dep?.price ?? 0} className="input" inputMode="numeric" dir="ltr" /></Field>
            <Field label="מטבע">
              <select name="currency" defaultValue={dep?.currency ?? "₪"} className="input">
                <option>₪</option>
                <option>$</option>
                <option>€</option>
              </select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="מדריך"><input name="guideName" defaultValue={dep?.guideName ?? ""} className="input" /></Field>
            <Field label="הערה ליד המדריך"><input name="guideNote" defaultValue={dep?.guideNote ?? ""} className="input" /></Field>
          </div>
        </Section>

        <Section title="תצוגה באתר והרשמה">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="סטטוס באתר" hint="למשל: ההרשמה החלה, מקומות אחרונים. ריק = לפי הסטטוס"><input name="siteStatus" defaultValue={dep?.siteStatus ?? ""} className="input" /></Field>
            <Field label="קישור הרשמה חיצוני" hint="ריק = טופס ההרשמה של האתר"><input name="registerUrl" defaultValue={dep?.registerUrl ?? ""} className="input" dir="ltr" /></Field>
          </div>
          <TextF label="עמוד תודה אחרי ההרשמה" path="thankYouUrl" ltr hint="ריק = הודעת תודה בטופס" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="showOnSite" defaultChecked={dep?.showOnSite ?? true} className="accent-brand-600" /> מוצג באתר
          </label>
          <CheckF label="הסתרת בקשת פרטי דרכון" path="hidePassport" />
        </Section>

        <Section title="חלוקת תשלום">
          <CheckF label="פעיל (אחרת כל הסכום נגבה בהרשמה)" path="payments.active" />
          <ShowIf path="payments.active">
            <NumF label="כמות מקדמות" path="payments.maxPayments" min={0} hint="כמה מהשורות למטה נגבות. ריק = כולן" />
            <ListF
              label="הגדרת מקדמות (סכום למטייל)"
              path="payments.installments"
              newItem={() => ({ title: "", amount: null, vat: false, immediate: false })}
              itemTitle={(it, i) => `${i + 1}. ${String(it.title || "מקדמה")}${it.amount ? ` · ${it.amount}` : ""}${it.immediate ? " · מיידי" : ""}`}
              addLabel="+ מקדמה"
            >
              {(p) => (
                <>
                  <TextF label="כותרת לחשבונית" path={[...p, "title"]} />
                  <NumF label="סכום" path={[...p, "amount"]} min={0} />
                  <div className="flex flex-wrap gap-4">
                    <CheckF label='כולל מע"מ' path={[...p, "vat"]} />
                    <CheckF label="תשלום מיידי (נגבה בהרשמה)" path={[...p, "immediate"]} />
                  </div>
                </>
              )}
            </ListF>
            <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
              <TextF label="תשלום גמר חשבון – כותרת לחשבונית" path="payments.finalTitle" />
              <div className="pb-2"><CheckF label='כולל מע"מ' path="payments.finalVat" /></div>
            </div>
            <TextF label="כותרת טקסט בסיכום הזמנה" path="payments.summaryTitle" />
            <RichF label="טקסט בסיכום הזמנה" path="payments.summaryText" small />
          </ShowIf>
        </Section>

        <Section title="לינה">
          <CheckF label="האם הטיול כולל בחירת אפשרויות לינה?" path="hotel" />
          <ShowIf path="hotel">
            <NumF label="תוספת ליחיד בחדר" path="singleSupplement" min={0} />
            <CheckF label="האם הטיול כולל חדרי פרימיום" path="premium" />
            <ShowIf path="premium">
              <div className="grid gap-3 sm:grid-cols-3">
                {(["single", "double", "triple"] as const).map((k) => (
                  <div key={k} className="space-y-2 rounded-md bg-zinc-50 p-2.5">
                    <div className="text-xs font-semibold text-zinc-600">{k === "single" ? "חדר ליחיד" : k === "double" ? "חדר זוגי" : "חדר טריפל"}</div>
                    <TextF label="שם מוצר" path={`premiumPrices.${k}.name`} />
                    <NumF label={k === "single" ? "מחיר לחדר" : "מחיר למטייל"} path={`premiumPrices.${k}.price`} min={0} />
                  </div>
                ))}
              </div>
            </ShowIf>
          </ShowIf>
        </Section>

        <Section title="טיסות">
          <CheckF label="האם הטיול כולל טיסות?" path="flights" />
          <ShowIf path="flights">
            <FlightFields path="outbound" title="טיסת הלוך" />
            <FlightFields path="inbound" title="טיסת חזור" />
            <CheckF label="הסתרת העדפות טיסה בטופס ההרשמה" path="hideFlightPrefs" />
            <ListF label="מחירי מושבים" path="seatPrices" newItem={() => ({ seatType: "", normal: null, window: null })} itemTitle={(it) => String(it.seatType || "סוג מושב")} addLabel="+ סוג מושב">
              {(p) => (
                <div className="grid gap-2 sm:grid-cols-3">
                  <TextF label="סוג מושב" path={[...p, "seatType"]} />
                  <NumF label="מחיר רגיל" path={[...p, "normal"]} min={0} />
                  <NumF label="מחיר מושב חלון" path={[...p, "window"]} min={0} />
                </div>
              )}
            </ListF>
            <ListF label="כבודה" path="baggage" newItem={() => ({ label: "", price: null })} itemTitle={(it) => String(it.label || "כבודה")} addLabel="+ אפשרות כבודה">
              {(p) => (
                <div className="grid gap-2 sm:grid-cols-2">
                  <TextF label="תיאור" path={[...p, "label"]} />
                  <NumF label="מחיר" path={[...p, "price"]} min={0} />
                </div>
              )}
            </ListF>
            <ListF label="ביטוח ביטול טיסה" path="cancellation" newItem={() => ({ label: "", price: null })} itemTitle={(it) => String(it.label || "ביטוח")} addLabel="+ אפשרות ביטוח">
              {(p) => (
                <div className="grid gap-2 sm:grid-cols-2">
                  <TextF label="תיאור" path={[...p, "label"]} />
                  <NumF label="מחיר" path={[...p, "price"]} min={0} />
                </div>
              )}
            </ListF>
            <ListF label="ארוחות בטיסה" path="meals" newItem={() => ({ label: "" })} itemTitle={(it) => String(it.label || "ארוחה")} addLabel="+ ארוחה">
              {(p) => <TextF label="תיאור" path={[...p, "label"]} />}
            </ListF>
          </ShowIf>
        </Section>
      </DocState>
    </div>
  );
}

// "תנאי השתתפות והסכמה": the checkboxes shown on the registration form's payment step
export function TripTermsFields({ terms }: { terms: unknown }) {
  return (
    <DocState name="checkoutTerms" initial={{ list: parseAgreements(terms) }}>
      <ListF
        label="תנאי השתתפות והסכמה (בטופס ההרשמה)"
        path="list"
        newItem={() => ({ text: "", required: true, checked: false })}
        itemTitle={(it) => String(it.text || "תנאי").slice(0, 60)}
        addLabel="+ תנאי"
      >
        {(p) => (
          <>
            <TextF label="תוכן" path={[...p, "text"]} area />
            <div className="flex gap-4">
              <CheckF label="שדה חובה" path={[...p, "required"]} />
              <CheckF label="מסומן כברירת מחדל" path={[...p, "checked"]} />
            </div>
          </>
        )}
      </ListF>
    </DocState>
  );
}
