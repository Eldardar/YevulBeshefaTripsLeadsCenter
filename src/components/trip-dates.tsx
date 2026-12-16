import { DEPARTURE_STATUSES } from "@/lib/constants";
import { toDateInput } from "@/lib/time";
import { Field, Select } from "./ui";

export type DepartureForForm = {
  id: string;
  startDate: Date;
  endDate: Date | null;
  capacity: number;
  price: number;
  status: string;
  guideName: string | null;
  guideNote: string | null;
  currency: string;
};

// A trip date ("מוצר"): dates, places, price and guide
export function DepartureFields({ tripId, dep }: { tripId: string; dep?: DepartureForForm }) {
  return (
    <>
      <input type="hidden" name="tripId" value={tripId} />
      {dep && <input type="hidden" name="id" value={dep.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="תאריך יציאה *"><input type="date" name="startDate" defaultValue={toDateInput(dep?.startDate)} className="input" required /></Field>
        <Field label="תאריך חזרה"><input type="date" name="endDate" defaultValue={toDateInput(dep?.endDate)} className="input" /></Field>
        <Field label="מלאי (מספר מקומות)"><input type="number" name="capacity" defaultValue={dep?.capacity ?? 20} className="input" /></Field>
        {dep && <Field label="סטטוס"><Select name="status" options={DEPARTURE_STATUSES.filter((s) => s.key !== "COMPLETED" && s.key !== "SOLD_OUT")} defaultValue={dep.status === "SOLD_OUT" ? "OPEN" : dep.status} /></Field>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="מחיר לאדם בחדר זוגי"><input name="price" defaultValue={dep?.price ?? 0} className="input" inputMode="numeric" dir="ltr" /></Field>
        <Field label="מטבע">
          <select name="currency" defaultValue={dep?.currency ?? "₪"} className="input">
            <option>₪</option>
            <option>$</option>
            <option>€</option>
          </select>
        </Field>
        <Field label="מדריך"><input name="guideName" defaultValue={dep?.guideName ?? ""} className="input" /></Field>
        <Field label="הערה ליד המדריך"><input name="guideNote" defaultValue={dep?.guideNote ?? ""} className="input" /></Field>
      </div>
    </>
  );
}
