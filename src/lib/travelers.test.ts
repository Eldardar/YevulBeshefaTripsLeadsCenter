// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { genderKey, nameKey, parseDay, passportKey, travelersFromWooMeta } from "./travelers";
import { defaultCheckout, emptyPassenger, travelersFromCheckout, type CheckoutInput } from "./checkout";
import { israelDateKey } from "./time";

test("passport key ignores spaces and dashes, rejects too short", () => {
  assert.equal(passportKey(" 12 345-678 "), "12345678");
  assert.equal(passportKey("ab12345"), "AB12345");
  assert.equal(passportKey("123"), null);
  assert.equal(passportKey(null), null);
});

test("gender from Hebrew labels and keys", () => {
  assert.equal(genderKey("זכר"), "MALE");
  assert.equal(genderKey("נקבה"), "FEMALE");
  assert.equal(genderKey("FEMALE"), "FEMALE");
  assert.equal(genderKey("אחר"), "OTHER");
  assert.equal(genderKey("?"), null);
});

test("dates from ISO and DD/MM/YYYY, nonsense rejected", () => {
  assert.equal(israelDateKey(parseDay("1990-01-31")!), "1990-01-31");
  assert.equal(israelDateKey(parseDay("31/01/1990")!), "1990-01-31");
  assert.equal(parseDay("1990-13-01"), null);
  assert.equal(parseDay(""), null);
});

test("names compared without spaces, quotes or dashes", () => {
  assert.equal(nameKey("בר-און", "דנה"), nameKey("בר און", "דנה"));
  assert.notEqual(nameKey("דנה", "כהן"), nameKey("דנה", "לוי"));
});

test("WooCommerce meta: travelers, rooms by name, flights and emergency contact", () => {
  const meta = [
    { key: "passenger_first_name", value: ["דנה", "יוסי"] },
    { key: "passenger_last_name", value: ["כהן", "כהן"] },
    { key: "passenger_food", value: ["צמחוני", "רגיל"] },
    { key: "passenger_gender", value: ["נקבה", "זכר"] },
    { key: "passenger_dob", value: ["1980-05-01", ""] },
    { key: "passenger_passport_number", value: ["12345678", "87654321"] },
    { key: "passenger_passport_expire_date", value: ["2031-01-01", "2030-06-01"] },
    { key: "passenger_flight_seat", value: ["yes", "no"] },
    { key: "passenger_flight_class", value: { 0: "תיירים", 1: "עסקים" } },
    { key: "passengers_in_room", value: ["דנה כהן,יוסי כהן"] },
    { key: "room_size", value: ["Twin"] },
    { key: "room_type", value: ["premium-double"] },
    { key: "emergency_name", value: "אמא" },
    { key: "emergency_phone", value: "0501234567" },
    { key: "book_self_radio", value: "אני מבקש/ת שאתם (ארץ) תזמינו לי את הטיסות" },
  ];
  const w = travelersFromWooMeta(meta);
  assert.equal(w.travelers.length, 2);
  const [a, b] = w.travelers;
  assert.equal(a.firstName, "דנה");
  assert.equal(a.gender, "FEMALE");
  assert.equal(israelDateKey(a.birthDate!), "1980-05-01");
  assert.equal(b.birthDate, null);
  assert.equal(a.windowSeat, true);
  assert.equal(b.windowSeat, false);
  assert.equal(b.flightClass, "עסקים");
  assert.deepEqual([a.roomNo, a.roomSize, a.roomLevel], [1, "twin", "premium"]);
  assert.equal(b.roomNo, 1);
  assert.equal(w.emergencyName, "אמא");
  assert.equal(w.flightBooking, "US");
});

test("WooCommerce meta without travelers", () => {
  const w = travelersFromWooMeta(undefined);
  assert.deepEqual(w.travelers, []);
  assert.equal(w.flightBooking, null);
});

test("checkout answers → travelers: passport only when asked, room and flight picks", () => {
  const c = { ...defaultCheckout(), hidePassport: false, hotel: true, flights: true };
  const p1 = { ...emptyPassenger(), firstName: "דנה", lastName: "כהן", gender: "נקבה", passportNumber: "12345678", passportExpires: "2031-01-01", food: "טבעוני" };
  const p2 = { ...emptyPassenger(), firstName: "יוסי", lastName: "כהן" };
  const v: CheckoutInput = {
    buyer: { firstName: "דנה", lastName: "כהן", phone: "0501234567", email: "a@b.co", homePhone: "", email2: "", emergencyName: "", emergencyPhone: "" },
    passengers: [p1, p2],
    rooms: [{ passengers: [1, 0], size: "double", level: "standard", findRoommate: false }],
    flights: [{ seat: "תיירים", window: true, baggage: "", cancellation: "", meal: "" }],
    flightBooking: "US",
    agreements: [],
    terms: true,
  };
  const [a, b] = travelersFromCheckout(c, v);
  assert.equal(a.gender, "FEMALE");
  assert.equal(a.passportNumber, "12345678");
  assert.equal(a.food, "טבעוני");
  assert.deepEqual([a.roomNo, b.roomNo, a.roomSize], [1, 1, "double"]);
  assert.equal(a.flightClass, "תיירים");
  assert.equal(a.windowSeat, true);
  assert.equal(b.flightClass, null);

  const hidden = travelersFromCheckout({ ...c, hidePassport: true }, v);
  assert.equal(hidden[0].passportNumber, null);
  assert.equal(hidden[0].gender, null);
});

test("registration steps never keep passport details", async () => {
  const { stepFields } = await import("./services/checkout-progress");
  const f = stepFields({
    billing_phone: "050",
    "passenger_first_name[]": ["דנה"],
    passenger_food: ["טבעוני"],
    passenger_passport_number: ["123"],
    passenger_passport_expire_date: ["2030-01-01"],
    passenger_surname_english: ["X"],
    passenger_firstname_english: ["Y"],
    passenger_gender: ["נקבה"],
    passenger_dob: ["1990-01-01"],
    agree: ["Boat"],
    agree11: ["agree11"],
    "bad key!": "x",
  });
  assert.deepEqual(Object.keys(f).sort(), ["agree11", "billing_phone", "passenger_first_name", "passenger_food"]);
});
