import { DESTINATIONS, EFFORT_LEVELS, TRIP_TYPES } from "@/lib/constants";
import { Field, Select } from "./ui";

export function depStatusColor(s: string) {
  return s === "OPEN" ? "emerald" : s === "SOLD_OUT" ? "red" : s === "COMPLETED" ? "violet" : "zinc";
}

export function TripFields({ trip }: { trip?: { id: string; internalName: string; publicName: string | null; destination: string; tripType: string; effortLevel: string; description: string | null; url: string | null; active: boolean } }) {
  return (
    <>
      {trip && <input type="hidden" name="id" value={trip.id} />}
      <Field label="שם פנימי *"><input name="internalName" defaultValue={trip?.internalName} className="input" required /></Field>
      <Field label="שם שיווקי"><input name="publicName" defaultValue={trip?.publicName ?? ""} className="input" /></Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="יעד"><Select name="destination" options={DESTINATIONS} defaultValue={trip?.destination} /></Field>
        <Field label="סוג טיול"><Select name="tripType" options={TRIP_TYPES} defaultValue={trip?.tripType} /></Field>
        <Field label="דרגת מאמץ"><Select name="effortLevel" options={EFFORT_LEVELS} defaultValue={trip?.effortLevel ?? "03"} /></Field>
      </div>
      <Field label="קישור לדף הטיול באתר"><input name="url" defaultValue={trip?.url ?? ""} className="input" dir="ltr" /></Field>
      <Field label="תיאור"><textarea name="description" defaultValue={trip?.description ?? ""} className="input" /></Field>
      <Field label="פעיל"><select name="active" defaultValue={trip?.active === false ? "no" : "yes"} className="input"><option value="yes">כן</option><option value="no">לא</option></select></Field>
    </>
  );
}
