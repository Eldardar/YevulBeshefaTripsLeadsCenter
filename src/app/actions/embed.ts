"use server";

import { db } from "@/lib/db";
import { phoneKey, emailKey } from "@/lib/phone";
import { intakeLead } from "@/lib/services/leads";
import { bool, fail, ok, str, type ActionState } from "@/lib/action";
import { clientIp, looksLikeBot, rateLimited } from "@/lib/rate-limit";

export async function submitWebsiteLead(_: ActionState, fd: FormData): Promise<ActionState> {
  const thanks = "תודה! פרטיך התקבלו ונחזור אליך בהקדם";
  // Bots fill the hidden field or submit instantly: pretend success, store nothing
  if (looksLikeBot(fd)) return ok(thanks);
  const ip = await clientIp();
  if (rateLimited(ip)) return fail("נשלחו יותר מדי פניות, נסו שוב מאוחר יותר");

  const firstName = str(fd, "firstName");
  const phone = str(fd, "phone");
  const email = str(fd, "email");
  if (!firstName) return fail("נא למלא שם פרטי");
  if (!phoneKey(phone)) return fail("נא למלא מספר טלפון תקין");
  if (email && !emailKey(email)) return fail("כתובת הדוא״ל אינה תקינה");

  const tripName = str(fd, "trip");
  const trip = tripName
    ? await db.trip.findFirst({ where: { OR: [{ internalName: tripName }, { publicName: tripName }] }, select: { id: true } })
    : null;
  const consent = bool(fd, "consent");

  try {
    await intakeLead({
      firstName,
      lastName: str(fd, "lastName") ?? "",
      phone,
      email,
      source: "WEBSITE_FORM",
      sourceDetail: ["טופס באתר", trip ? null : tripName, str(fd, "page")].filter(Boolean).join(" · "),
      tripId: trip?.id ?? null,
      consentEmail: consent,
      consentSms: consent,
      consentWhatsapp: consent,
      sendTripDetails: true,
    });
  } catch (e) {
    console.error("website lead form failed", e);
    return fail("אירעה שגיאה, נסו שוב או התקשרו אלינו");
  }
  return ok(thanks);
}
