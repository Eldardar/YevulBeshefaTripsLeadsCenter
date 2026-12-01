// Placeholder rendering for message templates.
export const PLACEHOLDERS: { key: string; label: string }[] = [
  { key: "שם_פרטי", label: "שם פרטי של הלקוח" },
  { key: "שם_מלא", label: "שם מלא של הלקוח" },
  { key: "שם_נציג", label: "שם הנציג" },
  { key: "טלפון_נציג", label: "טלפון הנציג" },
  { key: "חברה", label: "שם החברה" },
  { key: "ווצאפ_חברה", label: "מספר הווצאפ של החברה" },
  { key: "קישור_ווצאפ", label: "קישור לשיחת ווצאפ עם החברה" },
  { key: "טיול", label: "שם הטיול (אם קיים בהקשר)" },
  { key: "תאריך_טיול", label: "תאריך יציאה (אם קיים בהקשר)" },
  { key: "קישור_טיול", label: "קישור לדף הטיול באתר (אם קיים בהקשר)" },
  { key: "קישור_שאלון", label: "קישור לשאלון" },
  { key: "קישור_קלנדלי", label: "קישור לקביעת שיחה" },
];

export function renderTemplate(body: string, vars: Record<string, string | null | undefined>): string {
  return body.replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (m, k) => {
    const v = vars[k];
    return v == null || v === "" ? m : v;
  });
}
