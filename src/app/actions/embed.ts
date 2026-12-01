"use server";

import { headers } from "next/headers";
import { db } from "@/lib/db";
import { phoneKey, emailKey } from "@/lib/phone";
import { intakeLead } from "@/lib/services/leads";
import { bool, fail, ok, str, type ActionState } from "@/lib/action";

// Light abuse protection for the public website form: honeypot, minimum fill time, per-IP rate limit.
const MIN_FILL_MS = 2000;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, number[]>();

function rateLimited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (v.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
  return recent.length > MAX_PER_WINDOW;
}

export async function submitWebsiteLead(_: ActionState, fd: FormData): Promise<ActionState> {
  const thanks = "תודה! פרטיך התקבלו ונחזור אליך בהקדם";
  // Bots fill the hidden field or submit instantly: pretend success, store nothing
  if (str(fd, "website")) return ok(thanks);
  const startedAt = Number(str(fd, "t") ?? 0);
  if (!startedAt || Date.now() - startedAt < MIN_FILL_MS) return ok(thanks);

  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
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
