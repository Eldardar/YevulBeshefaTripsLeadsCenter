"use server";

import { db } from "@/lib/db";
import { emailKey, phoneKey } from "@/lib/phone";
import { intakeLead } from "@/lib/services/leads";
import { bool, fail, ok, str, type ActionState } from "@/lib/action";
import { clientIp, looksLikeBot, rateLimited } from "@/lib/rate-limit";

// Every form on the public website (trip page, footer, newsletter, "stay updated", popup) lands here
// and opens / updates a lead in the CRM. Replaces Contact Form 7 + the CRM forwarding snippet.
const FORMS: Record<string, { label: string; needsPhone: boolean; needsName: boolean }> = {
  trip: { label: "עמוד טיול", needsPhone: true, needsName: true },
  register: { label: "הישארו מעודכנים", needsPhone: true, needsName: true },
  contact: { label: "צור קשר (פוטר)", needsPhone: true, needsName: true },
  newsletter: { label: "הרשמה לעדכונים", needsPhone: false, needsName: false },
  popup: { label: "פופאפ יציאה", needsPhone: true, needsName: true },
};

export async function submitSiteForm(_: ActionState, fd: FormData): Promise<ActionState> {
  const thanks = "תודה! פרטיך התקבלו ונחזור אליך בהקדם";
  if (looksLikeBot(fd)) return ok(thanks);
  if (rateLimited(await clientIp())) return fail("נשלחו יותר מדי פניות, נסו שוב מאוחר יותר");

  const form = FORMS[str(fd, "form") ?? ""] ?? FORMS.contact;
  const firstName = str(fd, "firstName") ?? "";
  const phone = str(fd, "phone");
  const email = str(fd, "email");
  if (form.needsName && !firstName) return fail("נא למלא שם");
  if (form.needsPhone && !phoneKey(phone)) return fail("נא למלא מספר טלפון תקין");
  if (phone && !phoneKey(phone)) return fail("מספר הטלפון אינו תקין");
  if (email && !emailKey(email)) return fail("כתובת הדוא״ל אינה תקינה");
  if (!phone && !email) return fail("נא למלא טלפון או דוא״ל");

  const tripSlug = str(fd, "trip");
  const trip = tripSlug ? await db.trip.findFirst({ where: { slug: tripSlug }, select: { id: true } }) : null;
  const consent = bool(fd, "consent");
  const subject = str(fd, "subject");
  const message = [subject && subject !== "נושא הפניה" ? `נושא: ${subject}` : null, str(fd, "message")].filter(Boolean).join("\n") || null;

  try {
    await intakeLead({
      firstName,
      lastName: str(fd, "lastName") ?? "",
      phone: phone ?? null,
      email: email ?? null,
      source: "WEBSITE_FORM",
      sourceDetail: ["אתר", form.label, str(fd, "page")].filter(Boolean).join(" · "),
      message,
      tripId: trip?.id ?? null,
      consentEmail: consent,
      consentSms: consent,
      consentWhatsapp: consent,
      sendTripDetails: !!trip,
    });
  } catch (e) {
    console.error("site form failed", e);
    return fail("אירעה שגיאה, נסו שוב או התקשרו אלינו");
  }
  return ok(thanks);
}
