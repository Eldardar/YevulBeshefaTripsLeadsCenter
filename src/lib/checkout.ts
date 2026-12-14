// Online registration ("הירשמו עכשיו") for a trip date: what the admin sets per date, and the price
// of what the traveler picks. Mirrors the WordPress "Trip Dates" fields (ACF dates_list) and checkout.
// Pure functions only: used by the CRM form, the site's checkout form and the server action.

import { emptyTraveler, genderKey, parseDay, type TravelerInput } from "./travelers";

export type Installment = { title: string; amount: number | null; vat: boolean; immediate: boolean };
export type PriceRow = { label: string; price: number | null };
export type SeatRow = { seatType: string; normal: number | null; window: number | null };
export type Flight = { name: string; image: string; number: string; time: string; landing: string };
export type PremiumRoom = { name: string; price: number | null };

export type CheckoutConfig = {
  thankYouUrl: string;
  // "Hide Passport Details Request": no passport step
  hidePassport: boolean;
  payments: {
    // "חלוקת תשלום": off = the whole price is charged on registration
    active: boolean;
    // "כמות מקדמות": how many of the rows below count
    maxPayments: number | null;
    installments: Installment[];
    finalTitle: string;
    finalVat: boolean;
    summaryTitle: string;
    summaryText: string;
  };
  // "האם הטיול כולל בחירת אפשרויות לינה?": rooms step + single supplement
  hotel: boolean;
  singleSupplement: number | null;
  premium: boolean;
  premiumPrices: { single: PremiumRoom; double: PremiumRoom; triple: PremiumRoom };
  // "האם הטיול כולל טיסות?"
  flights: boolean;
  outbound: Flight;
  inbound: Flight;
  hideFlightPrefs: boolean;
  seatPrices: SeatRow[];
  baggage: PriceRow[];
  cancellation: PriceRow[];
  meals: { label: string }[];
};

export type Agreement = { text: string; required: boolean; checked: boolean };

const emptyFlight = (): Flight => ({ name: "", image: "", number: "", time: "", landing: "" });

export function defaultCheckout(): CheckoutConfig {
  return {
    thankYouUrl: "",
    hidePassport: true,
    payments: { active: false, maxPayments: null, installments: [], finalTitle: "", finalVat: false, summaryTitle: "", summaryText: "" },
    hotel: false,
    singleSupplement: null,
    premium: false,
    premiumPrices: {
      single: { name: "חדר פרימיום ליחיד", price: null },
      double: { name: 'תוספת לחדר "פרימיום" למטייל בחדר זוגי', price: null },
      triple: { name: 'תוספת לחדר "פרימיום" למטייל בחדר טריפל', price: null },
    },
    flights: false,
    outbound: emptyFlight(),
    inbound: emptyFlight(),
    hideFlightPrefs: false,
    seatPrices: [],
    baggage: [],
    cancellation: [],
    meals: [],
  };
}

// ---- Parsing (anything stored or posted → a complete, safe config) ----

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const arr = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(obj) : []);
const s = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const b = (v: unknown) => v === true || v === "1" || v === "on" || v === "true";
const n = (v: unknown): number | null => {
  const x = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.replace(/[^\d.-]/g, "")) : NaN;
  return Number.isFinite(x) && x >= 0 ? Math.round(x) : null;
};
const flight = (v: unknown): Flight => {
  const f = obj(v);
  return { name: s(f.name), image: s(f.image, 1000), number: s(f.number, 40), time: s(f.time, 60), landing: s(f.landing, 60) };
};
const room = (v: unknown, fallback: PremiumRoom): PremiumRoom => {
  const r = obj(v);
  return { name: s(r.name) || fallback.name, price: n(r.price) };
};

// `legacySingle`: the date's single supplement from before these settings existed (imported dates)
export function parseCheckout(raw: unknown, legacySingle?: number | null): CheckoutConfig {
  const d = defaultCheckout();
  const c = obj(raw);
  const p = obj(c.payments);
  const pp = obj(c.premiumPrices);
  const stored = Object.keys(c).length > 0;
  const singleSupplement = stored ? n(c.singleSupplement) : (legacySingle ?? null);
  return {
    thankYouUrl: s(c.thankYouUrl, 1000),
    hidePassport: stored ? b(c.hidePassport) : true,
    payments: {
      active: b(p.active),
      maxPayments: n(p.maxPayments),
      installments: arr(p.installments)
        .map((r) => ({ title: s(r.title), amount: n(r.amount), vat: b(r.vat), immediate: b(r.immediate) }))
        .slice(0, 12),
      finalTitle: s(p.finalTitle),
      finalVat: b(p.finalVat),
      summaryTitle: s(p.summaryTitle),
      summaryText: s(p.summaryText, 20000),
    },
    hotel: stored ? b(c.hotel) : singleSupplement != null,
    singleSupplement,
    premium: b(c.premium),
    premiumPrices: { single: room(pp.single, d.premiumPrices.single), double: room(pp.double, d.premiumPrices.double), triple: room(pp.triple, d.premiumPrices.triple) },
    flights: b(c.flights),
    outbound: flight(c.outbound),
    inbound: flight(c.inbound),
    hideFlightPrefs: b(c.hideFlightPrefs),
    seatPrices: arr(c.seatPrices).map((r) => ({ seatType: s(r.seatType), normal: n(r.normal), window: n(r.window) })).filter((r) => r.seatType).slice(0, 20),
    baggage: arr(c.baggage).map((r) => ({ label: s(r.label), price: n(r.price) })).filter((r) => r.label).slice(0, 20),
    cancellation: arr(c.cancellation).map((r) => ({ label: s(r.label), price: n(r.price) })).filter((r) => r.label).slice(0, 20),
    meals: arr(c.meals).map((r) => ({ label: s(r.label) })).filter((r) => r.label).slice(0, 20),
  };
}

export function parseAgreements(raw: unknown): Agreement[] {
  return arr(raw)
    .map((r) => ({ text: s(r.text, 2000), required: b(r.required), checked: b(r.checked) }))
    .filter((a) => a.text)
    .slice(0, 20);
}

// Installment rows that count ("כמות מקדמות" limits them), without empty ones
export function activeInstallments(c: CheckoutConfig): Installment[] {
  const rows = c.payments.maxPayments ? c.payments.installments.slice(0, c.payments.maxPayments) : c.payments.installments;
  return rows.filter((r) => r.amount);
}

// ---- What the traveler picked ----

export const ROOM_SIZES = [
  { key: "single", label: "חדר ליחיד", beds: 1 },
  { key: "double", label: "חדר עם מיטה זוגית", beds: 2 },
  { key: "twin", label: "חדר עם 2 מיטות נפרדות", beds: 2 },
  { key: "triple", label: "חדר עם 3 מיטות נפרדות", beds: 3 },
] as const;
export type RoomSize = (typeof ROOM_SIZES)[number]["key"];

// Room level: single supplement / standard / premium
export type RoomLevel = "single" | "standard" | "premium";

export type RoomPick = { passengers: number[]; size: RoomSize; level: RoomLevel; findRoommate: boolean };
export type FlightPick = { seat: string; window: boolean; baggage: string; cancellation: string; meal: string };

export const bedsOf = (size: string) => ROOM_SIZES.find((r) => r.key === size)?.beds ?? 2;

// Room sizes that fit a number of travelers (as in WordPress: 1 → single, 2 → double/twin, 3 → triple)
export function sizesFor(count: number): RoomSize[] {
  if (count <= 1) return ["single"];
  if (count === 2) return ["double", "twin"];
  return ["triple"];
}

export function levelsFor(c: CheckoutConfig, size: RoomSize, findRoommate: boolean): { key: RoomLevel; label: string }[] {
  const cur = (v: number | null) => (v ? ` - ${v}` : "");
  const out: { key: RoomLevel; label: string }[] = [];
  if (size === "single") {
    if (findRoommate) out.push({ key: "standard", label: "חדר סטנדרט (עם שותף/ה)" });
    else out.push({ key: "single", label: `תוספת חדר ליחיד${cur(c.singleSupplement)}` });
  } else out.push({ key: "standard", label: "חדר סטנדרט" });
  if (c.premium) {
    const p = size === "single" ? c.premiumPrices.single : size === "triple" ? c.premiumPrices.triple : c.premiumPrices.double;
    if (p.price) out.push({ key: "premium", label: `${p.name}${cur(p.price)}` });
  }
  return out;
}

export type Line = { label: string; unit: number; qty: number; total: number };
export type Quote = {
  lines: Line[];
  total: number;
  // Charged on registration, then the scheduled payments and the final balance
  now: number;
  later: { title: string; amount: number }[];
  balance: number;
  balanceTitle: string;
};

// Prices are per traveler unless the room itself is priced (single supplement, premium single)
export function quote(c: CheckoutConfig, price: number, tripName: string, pax: number, rooms: RoomPick[], flights: FlightPick[]): Quote {
  const lines: Line[] = [];
  const add = (label: string, unit: number, qty: number) => {
    if (unit > 0 && qty > 0) lines.push({ label, unit, qty, total: unit * qty });
  };
  add(tripName, price, pax);

  if (c.hotel) {
    let singles = 0;
    const premium = { single: 0, double: 0, triple: 0 };
    for (const r of rooms) {
      const people = r.passengers.length || bedsOf(r.size);
      if (r.size === "single" && r.level === "single") singles++;
      if (r.level === "premium") {
        if (r.size === "single") premium.single++;
        else if (r.size === "triple") premium.triple += people;
        else premium.double += people;
      }
    }
    add("תוספת חדר ליחיד", c.singleSupplement ?? 0, singles);
    if (c.premium) {
      add(c.premiumPrices.single.name, c.premiumPrices.single.price ?? 0, premium.single);
      add(c.premiumPrices.double.name, c.premiumPrices.double.price ?? 0, premium.double);
      add(c.premiumPrices.triple.name, c.premiumPrices.triple.price ?? 0, premium.triple);
    }
  }

  if (c.flights && !c.hideFlightPrefs) {
    const tally = new Map<string, { unit: number; qty: number }>();
    const bump = (label: string, unit: number | null | undefined) => {
      if (!unit) return;
      const t = tally.get(label) ?? { unit, qty: 0 };
      t.qty++;
      tally.set(label, t);
    };
    for (const f of flights) {
      const seat = c.seatPrices.find((x) => x.seatType === f.seat);
      if (seat) bump(`מושב ${seat.seatType}${f.window ? " (חלון)" : ""}`, f.window ? (seat.window ?? seat.normal) : seat.normal);
      const bag = c.baggage.find((x) => x.label === f.baggage);
      if (bag) bump(bag.label, bag.price);
      const ins = c.cancellation.find((x) => x.label === f.cancellation);
      if (ins) bump(ins.label, ins.price);
    }
    for (const [label, t] of tally) add(label, t.unit, t.qty);
  }

  const total = lines.reduce((sum, l) => sum + l.total, 0);
  if (!c.payments.active) return { lines, total, now: total, later: [], balance: 0, balanceTitle: "" };

  let now = 0;
  const later: { title: string; amount: number }[] = [];
  let left = total;
  for (const r of activeInstallments(c)) {
    const amount = Math.min((r.amount ?? 0) * pax, left);
    if (amount <= 0) continue;
    left -= amount;
    if (r.immediate) now += amount;
    else later.push({ title: r.title || "תשלום", amount });
  }
  return { lines, total, now, later, balance: left, balanceTitle: c.payments.finalTitle || "יתרה לתשלום" };
}

// ---- The registration form's answers (posted as JSON) ----

export type Buyer = { firstName: string; lastName: string; phone: string; email: string; homePhone: string; email2: string; emergencyName: string; emergencyPhone: string };
export type Passenger = {
  firstName: string;
  lastName: string;
  medical: string;
  food: string;
  note: string;
  // Passport step (unless hidden for the date)
  firstNameEn: string;
  lastNameEn: string;
  gender: string;
  birthDate: string;
  passportNumber: string;
  citizenship: string;
  passportIssued: string;
  passportExpires: string;
  issuePlace: string;
};
// flightBooking: US (the company books the flights) / SELF
export type CheckoutInput = { buyer: Buyer; passengers: Passenger[]; rooms: RoomPick[]; flights: FlightPick[]; flightBooking: string; agreements: boolean[]; terms: boolean };

export const FOODS = ["רגיל", "צמחוני", "טבעוני"];
export const MAX_PAX = 10;

export const emptyPassenger = (): Passenger => ({
  firstName: "",
  lastName: "",
  medical: "",
  food: "",
  note: "",
  firstNameEn: "",
  lastNameEn: "",
  gender: "",
  birthDate: "",
  passportNumber: "",
  citizenship: "",
  passportIssued: "",
  passportExpires: "",
  issuePlace: "",
});
export const emptyFlightPick = (): FlightPick => ({ seat: "", window: false, baggage: "", cancellation: "", meal: "" });

export type StepKey = "buyer" | "passengers" | "rooms" | "flights" | "payment";

export function stepsFor(c: CheckoutConfig): { key: StepKey; label: string }[] {
  return [
    { key: "buyer", label: "פרטי מזמין" },
    { key: "passengers", label: c.hidePassport ? "פרטי המטיילים והעדפות" : "פרטי דרכון והעדפות" },
    ...(c.hotel ? [{ key: "rooms" as const, label: "הרכב חדרים" }] : []),
    ...(c.flights && !c.hideFlightPrefs ? [{ key: "flights" as const, label: "טיסות" }] : []),
    { key: "payment", label: "תשלום" },
  ];
}

const digits = (v: string) => v.replace(/\D/g, "");
const isPhone = (v: string) => digits(v).length >= 9 && digits(v).length <= 13;
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

// First problem in a step, or null. Same rules in the browser and on the server.
export function checkStep(c: CheckoutConfig, step: StepKey, v: CheckoutInput, agreements: Agreement[]): string | null {
  if (step === "buyer") {
    const b = v.buyer;
    if (!b.firstName.trim() || !b.lastName.trim()) return "נא למלא שם פרטי ושם משפחה";
    if (!isPhone(b.phone)) return "נא למלא טלפון נייד תקין";
    if (!isEmail(b.email)) return "נא למלא כתובת דוא״ל תקינה";
    if (b.email2.trim() && !isEmail(b.email2)) return "כתובת הדוא״ל הנוספת אינה תקינה";
    if (!b.emergencyName.trim() || !isPhone(b.emergencyPhone)) return "נא למלא שם וטלפון של איש קשר למקרה חירום";
    return null;
  }
  if (step === "passengers") {
    if (v.passengers.length < 1 || v.passengers.length > MAX_PAX) return "מספר מטיילים לא תקין";
    for (const [i, p] of v.passengers.entries()) {
      const who = `נוסע ${i + 1}`;
      if (!p.firstName.trim() || !p.lastName.trim()) return `${who}: נא למלא שם פרטי ושם משפחה בעברית`;
      if (!c.hidePassport) {
        if (!p.firstNameEn.trim() || !p.lastNameEn.trim()) return `${who}: נא למלא שם באנגלית כפי שמופיע בדרכון`;
        if (!p.gender) return `${who}: נא לבחור מין`;
        if (!p.birthDate) return `${who}: נא למלא תאריך לידה`;
        if (!p.passportNumber.trim()) return `${who}: נא למלא מספר דרכון`;
        if (!p.passportExpires) return `${who}: נא למלא תוקף דרכון`;
      }
    }
    return null;
  }
  if (step === "rooms") {
    if (!c.hotel) return null;
    const seen = new Set<number>();
    for (const [i, r] of v.rooms.entries()) {
      const who = `חדר ${i + 1}`;
      if (r.passengers.length === 0) return `${who}: נא לבחור את הנוסעים`;
      for (const p of r.passengers) {
        if (p < 0 || p >= v.passengers.length || seen.has(p)) return "כל נוסע משובץ בחדר אחד בלבד";
        seen.add(p);
      }
      if (!sizesFor(r.passengers.length).includes(r.size)) return `${who}: סוג החדר אינו מתאים למספר הנוסעים`;
      if (!levelsFor(c, r.size, r.findRoommate).some((l) => l.key === r.level)) return `${who}: נא לבחור את רמת החדר`;
    }
    if (seen.size !== v.passengers.length) return "נא לשבץ את כל הנוסעים בחדרים";
    return null;
  }
  if (step === "flights") {
    if (!c.flights || c.hideFlightPrefs) return null;
    for (const [i, f] of v.flights.slice(0, v.passengers.length).entries()) {
      if (c.seatPrices.length && !c.seatPrices.some((s) => s.seatType === f.seat)) return `נוסע ${i + 1}: נא לבחור סוג מושב`;
    }
    return null;
  }
  // payment
  if (!v.terms) return "יש לאשר את תנאי ההרשמה";
  for (const [i, a] of agreements.entries()) if (a.required && !v.agreements[i]) return "יש לאשר את כל תנאי ההשתתפות המסומנים כחובה";
  return null;
}

// Parse posted answers defensively (shape only; checkStep validates the content)
export function parseInput(raw: unknown): CheckoutInput {
  const r = obj(raw);
  const by = obj(r.buyer);
  const buyer: Buyer = {
    firstName: s(by.firstName, 60),
    lastName: s(by.lastName, 60),
    phone: s(by.phone, 30),
    email: s(by.email, 120),
    homePhone: s(by.homePhone, 30),
    email2: s(by.email2, 120),
    emergencyName: s(by.emergencyName, 100),
    emergencyPhone: s(by.emergencyPhone, 30),
  };
  const passengers = arr(r.passengers)
    .slice(0, MAX_PAX)
    .map((p) => {
      const e = emptyPassenger();
      for (const k of Object.keys(e) as (keyof Passenger)[]) e[k] = s(p[k], k === "note" || k === "medical" ? 1000 : 100);
      return e;
    });
  const rooms = arr(r.rooms)
    .slice(0, MAX_PAX)
    .map((x) => ({
      passengers: (Array.isArray(x.passengers) ? x.passengers : []).map(Number).filter((i) => Number.isInteger(i)),
      size: (ROOM_SIZES.some((z) => z.key === x.size) ? x.size : "double") as RoomSize,
      level: (["single", "standard", "premium"].includes(String(x.level)) ? x.level : "standard") as RoomLevel,
      findRoommate: b(x.findRoommate),
    }));
  const flights = arr(r.flights)
    .slice(0, MAX_PAX)
    .map((f) => ({ seat: s(f.seat), window: b(f.window), baggage: s(f.baggage), cancellation: s(f.cancellation), meal: s(f.meal) }));
  const agreements = (Array.isArray(r.agreements) ? r.agreements : []).slice(0, 20).map((x) => x === true);
  const flightBooking = r.flightBooking === "US" ? "US" : "SELF";
  return { buyer, passengers, rooms, flights, flightBooking, agreements, terms: r.terms === true };
}

// The answers as one row per traveler (passport details only when the date asks for them)
export function travelersFromCheckout(c: CheckoutConfig, v: CheckoutInput): TravelerInput[] {
  const prefs = c.flights && !c.hideFlightPrefs;
  return v.passengers.map((p, i) => {
    const t = emptyTraveler();
    t.firstName = p.firstName;
    t.lastName = p.lastName;
    t.food = p.food || null;
    t.medical = p.medical || null;
    t.note = p.note || null;
    if (!c.hidePassport) {
      t.firstNameEn = p.firstNameEn || null;
      t.lastNameEn = p.lastNameEn || null;
      t.gender = genderKey(p.gender);
      t.birthDate = parseDay(p.birthDate);
      t.citizenship = p.citizenship || null;
      t.passportNumber = p.passportNumber || null;
      t.passportIssued = parseDay(p.passportIssued);
      t.passportExpires = parseDay(p.passportExpires);
      t.passportIssuePlace = p.issuePlace || null;
    }
    if (c.hotel) {
      const r = v.rooms.findIndex((x) => x.passengers.includes(i));
      if (r >= 0) Object.assign(t, { roomNo: r + 1, roomSize: v.rooms[r].size, roomLevel: v.rooms[r].level, findRoommate: v.rooms[r].findRoommate });
    }
    const f = v.flights[i];
    if (prefs && f) Object.assign(t, { flightClass: f.seat || null, windowSeat: f.window, baggage: f.baggage || null, flightCancellation: f.cancellation || null, flightMeal: f.meal || null });
    return t;
  });
}
