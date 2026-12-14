import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { customerWhere, parseFilters } from "@/lib/queries/customers";
import { ACCOMMODATION, AGE_GROUPS, DESTINATIONS, EFFORT_LEVELS, GENDERS, LEAD_SOURCES, TRIP_TYPES, labelOf, statusLabel } from "@/lib/constants";
import { formatDate, israelDateKey } from "@/lib/time";
import { formatPhone } from "@/lib/phone";
import { buildXlsx, xlsxResponse } from "@/lib/excel";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const f = parseFilters(Object.fromEntries(req.nextUrl.searchParams));
  const customers = await db.customer.findMany({
    where: customerWhere(f, user.id),
    orderBy: { number: "asc" },
    include: { owner: true, inquiries: { orderBy: { createdAt: "desc" }, take: 1, include: { trips: true } } },
    take: 20000,
  });
  const labels = (list: { key: string; label: string }[], keys: string[]) => keys.map((k) => labelOf(list, k)).join(", ");
  const rows = customers.map((c) => {
    const i = c.inquiries[0];
    return {
      number: c.number,
      firstName: c.firstName,
      lastName: c.lastName,
      mobile1: formatPhone(c.mobile1),
      mobile2: formatPhone(c.mobile2),
      email1: c.email1,
      city: c.city,
      birthYear: c.birthYear,
      nameEn: [c.firstNameEn, c.lastNameEn].filter(Boolean).join(" "),
      gender: c.gender ? labelOf(GENDERS, c.gender) : "",
      food: c.foodPreference,
      passportExpires: formatDate(c.passportExpires),
      emergency: [c.emergencyName, formatPhone(c.emergencyPhone)].filter(Boolean).join(" "),
      ageGroup: labelOf(AGE_GROUPS, c.ageGroup),
      sorted: c.sorted ? "ממוין" : "לא ממוין",
      tripTypes: labels(TRIP_TYPES, c.tripTypes),
      effort: labels(EFFORT_LEVELS, c.effortLevels),
      accommodation: labels(ACCOMMODATION, c.accommodation),
      status: i ? statusLabel(i.status) : "",
      trips: i?.trips.map((t) => t.internalName).join(", ") ?? "",
      destinations: i ? labels(DESTINATIONS, i.destinations) : "",
      source: labelOf(LEAD_SOURCES, c.source),
      owner: c.owner?.name ?? "",
      consentWhatsapp: c.consentWhatsapp ? "כן" : "לא",
      consentSms: c.consentSms ? "כן" : "לא",
      consentEmail: c.consentEmail ? "כן" : "לא",
      blocked: c.blocked ? "כן" : "",
      createdAt: formatDate(c.createdAt),
    };
  });
  const buf = await buildXlsx("לקוחות", [
    { header: "מזהה", key: "number", width: 8 },
    { header: "שם פרטי", key: "firstName" },
    { header: "שם משפחה", key: "lastName" },
    { header: "נייד 1", key: "mobile1", width: 14 },
    { header: "נייד 2", key: "mobile2", width: 14 },
    { header: "מייל", key: "email1", width: 26 },
    { header: "ישוב", key: "city" },
    { header: "שנת לידה", key: "birthYear", width: 10 },
    { header: "קבוצת גיל", key: "ageGroup" },
    { header: "שם באנגלית", key: "nameEn", width: 22 },
    { header: "מין", key: "gender", width: 8 },
    { header: "מזון", key: "food", width: 10 },
    { header: "תוקף דרכון", key: "passportExpires", width: 12 },
    { header: "איש קשר לחירום", key: "emergency", width: 24 },
    { header: "מיון", key: "sorted", width: 10 },
    { header: "סוגי טיולים", key: "tripTypes", width: 30 },
    { header: "דרגת מאמץ", key: "effort", width: 20 },
    { header: "לינה", key: "accommodation", width: 30 },
    { header: "סטטוס פניה", key: "status", width: 22 },
    { header: "טיולים", key: "trips", width: 30 },
    { header: "יעדים", key: "destinations", width: 20 },
    { header: "מקור", key: "source", width: 18 },
    { header: "נציג", key: "owner" },
    { header: "דיוור ווצאפ", key: "consentWhatsapp", width: 10 },
    { header: "דיוור SMS", key: "consentSms", width: 10 },
    { header: "דיוור מייל", key: "consentEmail", width: 10 },
    { header: "חסום", key: "blocked", width: 8 },
    { header: "נוצר", key: "createdAt", width: 12 },
  ], rows);
  return xlsxResponse(buf, `לקוחות-${israelDateKey(new Date())}.xlsx`);
}
