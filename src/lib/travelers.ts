// Travelers on an order: the shape both registration paths (the CRM's own checkout and WooCommerce orders)
// are turned into before they are saved as OrderTraveler rows and copied onto customer cards.
import { israelTime } from "./time";

export type TravelerInput = {
  firstName: string;
  lastName: string;
  firstNameEn: string | null;
  lastNameEn: string | null;
  // MALE / FEMALE / OTHER
  gender: string | null;
  birthDate: Date | null;
  citizenship: string | null;
  passportNumber: string | null;
  passportIssued: Date | null;
  passportExpires: Date | null;
  passportIssuePlace: string | null;
  food: string | null;
  medical: string | null;
  note: string | null;
  roomNo: number | null;
  roomSize: string | null;
  roomLevel: string | null;
  findRoommate: boolean;
  flightClass: string | null;
  windowSeat: boolean;
  baggage: string | null;
  flightCancellation: string | null;
  flightMeal: string | null;
};

export const emptyTraveler = (): TravelerInput => ({
  firstName: "",
  lastName: "",
  firstNameEn: null,
  lastNameEn: null,
  gender: null,
  birthDate: null,
  citizenship: null,
  passportNumber: null,
  passportIssued: null,
  passportExpires: null,
  passportIssuePlace: null,
  food: null,
  medical: null,
  note: null,
  roomNo: null,
  roomSize: null,
  roomLevel: null,
  findRoommate: false,
  flightClass: null,
  windowSeat: false,
  baggage: null,
  flightCancellation: null,
  flightMeal: null,
});

export const text = (v: unknown, max = 300): string | null => {
  const t = typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
  return t ? t.slice(0, max) : null;
};

// Upper case letters and digits only, so "12 345-678" and "12345678" are the same passport
export function passportKey(v: string | null | undefined): string | null {
  const k = (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return k.length >= 5 ? k : null;
}

export function genderKey(v: unknown): string | null {
  const t = text(v)?.toLowerCase();
  if (!t) return null;
  if (["male", "m", "זכר"].includes(t)) return "MALE";
  if (["female", "f", "נקבה"].includes(t)) return "FEMALE";
  if (["other", "אחר"].includes(t)) return "OTHER";
  return null;
}

// "1990-01-31", "31/01/1990" or a Date → Israel midnight; nonsense → null
export function parseDay(v: unknown): Date | null {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  const t = text(v);
  if (!t) return null;
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) return valid(+m[3], +m[2], +m[1]);
  return null;
}
function valid(y: number, mo: number, d: number) {
  if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return israelTime(y, mo, d);
}

// Hebrew names compared loosely: spaces, quotes and dashes ignored
export const nameKey = (first: string | null | undefined, last: string | null | undefined) =>
  `${first ?? ""}${last ?? ""}`.toLowerCase().replace(/[\s'"`׳״\-.]/g, "");

// ---- WooCommerce order meta (the "Sini" theme stores each checkout field as an array per traveler / room) ----

type Meta = { key?: string; value?: unknown };

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : v == null || v === "" ? [] : [v]);

const ROOM_SIZE: Record<string, string> = { single: "single", double: "double", twin: "twin", triple: "triple" };

// room_type: single / standard / premium-single / premium-double / premium-triple
function roomLevel(v: unknown): string | null {
  const t = text(v)?.toLowerCase();
  if (!t) return null;
  if (t.startsWith("premium")) return "premium";
  return t === "single" || t === "standard" ? t : null;
}

export type WooTravelers = {
  travelers: TravelerInput[];
  emergencyName: string | null;
  emergencyPhone: string | null;
  flightBooking: string | null;
};

export function travelersFromWooMeta(meta: Meta[] | undefined): WooTravelers {
  const m = new Map<string, unknown>();
  for (const x of meta ?? []) if (x?.key) m.set(x.key, x.value);
  const col = (k: string) => list(m.get(k));
  const at = (k: string, i: number, max = 300) => text(col(k)[i], max);

  const firstNames = col("passenger_first_name");
  const travelers: TravelerInput[] = [];
  for (let i = 0; i < Math.min(firstNames.length, 20); i++) {
    const t = emptyTraveler();
    t.firstName = at("passenger_first_name", i, 60) ?? "";
    t.lastName = at("passenger_last_name", i, 60) ?? "";
    if (!t.firstName && !t.lastName) continue;
    t.firstNameEn = at("passenger_firstname_english", i, 60);
    t.lastNameEn = at("passenger_surname_english", i, 60);
    t.gender = genderKey(col("passenger_gender")[i]);
    t.birthDate = parseDay(col("passenger_dob")[i]);
    t.citizenship = at("passenger_passport_citizenship", i, 60);
    t.passportNumber = at("passenger_passport_number", i, 30);
    t.passportIssued = parseDay(col("passenger_passport_date")[i]);
    t.passportExpires = parseDay(col("passenger_passport_expire_date")[i]);
    t.passportIssuePlace = at("passenger_passport_issue_place", i, 100);
    t.food = at("passenger_food", i, 60);
    t.medical = at("passenger_medical", i, 1000);
    t.note = at("passenger_note", i, 1000);
    t.flightClass = at("passenger_flight_class", i, 100);
    t.windowSeat = at("passenger_flight_seat", i) === "yes";
    t.baggage = at("passenger_flight_baggage", i, 100);
    t.flightCancellation = at("passenger_flight_cancel", i, 100);
    t.flightMeal = at("passenger_flight_food", i, 100);
    travelers.push(t);
  }

  // Rooms: passengers_in_room[r] holds the room's traveler names (comma separated)
  const inRoom = col("passengers_in_room");
  inRoom.forEach((names, r) => {
    const size = ROOM_SIZE[text(col("room_size")[r])?.toLowerCase() ?? ""] ?? null;
    const level = roomLevel(col("room_type")[r]);
    for (const name of String(names ?? "").split(",")) {
      const k = nameKey(name, "");
      const t = k && travelers.find((x) => x.roomNo == null && nameKey(x.firstName, x.lastName) === k);
      if (t) Object.assign(t, { roomNo: r + 1, roomSize: size, roomLevel: level });
    }
  });

  const booking = text(m.get("book_self_radio"));
  return {
    travelers,
    emergencyName: text(m.get("emergency_name"), 100),
    emergencyPhone: text(m.get("emergency_phone"), 30),
    flightBooking: !booking ? null : /בעצמי/.test(booking) ? "SELF" : "US",
  };
}

export const ROOM_SIZES = [
  { key: "single", label: "חדר ליחיד", beds: 1 },
  { key: "double", label: "חדר עם מיטה זוגית", beds: 2 },
  { key: "twin", label: "חדר עם 2 מיטות נפרדות", beds: 2 },
  { key: "triple", label: "חדר עם 3 מיטות נפרדות", beds: 3 },
] as const;
