import type { Customer, Prisma } from "@prisma/client";
import { db } from "../db";
import { ageGroupFromBirthYear } from "../age";
import { israelParts } from "../time";
import { nameKey, passportKey, type TravelerInput } from "../travelers";
import { logInteraction } from "./timeline";

const COMPANION_RELATION = "נוסע/ת באותה הזמנה";

// Finds the customer card of a traveler: by passport, then the buyer by name, then a customer
// already linked to the buyer by name. Otherwise opens a new card linked to the buyer.
async function resolveCustomer(t: TravelerInput, buyer: Customer, taken: Set<string>): Promise<{ customer: Customer; created: boolean }> {
  const pk = passportKey(t.passportNumber);
  if (pk) {
    const byPassport = await db.customer.findFirst({ where: { passportKey: pk, id: { notIn: [...taken] } }, orderBy: { createdAt: "asc" } });
    if (byPassport) return { customer: byPassport, created: false };
  }
  const key = nameKey(t.firstName, t.lastName);
  if (!taken.has(buyer.id) && key === nameKey(buyer.firstName, buyer.lastName)) return { customer: buyer, created: false };

  const links = await db.customerLink.findMany({
    where: { OR: [{ fromId: buyer.id }, { toId: buyer.id }] },
    include: { from: true, to: true },
  });
  const linked = links.map((l) => (l.fromId === buyer.id ? l.to : l.from)).find((c) => !taken.has(c.id) && nameKey(c.firstName, c.lastName) === key);
  if (linked) return { customer: linked, created: false };

  const customer = await db.customer.create({
    data: { firstName: t.firstName || "ללא שם", lastName: t.lastName, source: "COMPANION", ownerId: buyer.ownerId },
  });
  await logInteraction({
    customerId: customer.id,
    type: "SYSTEM",
    body: `נפתח כרטיס לקוח: נוסע/ת בהזמנה של ${buyer.firstName} ${buyer.lastName} (#${buyer.number})`,
    automatic: true,
  });
  return { customer, created: true };
}

// The traveler's details as customer-card fields: only what was filled in, so nothing is erased.
// The passport is replaced only by one that expires the same day or later (an old order replayed keeps the new passport).
export function customerUpdate(c: Customer, t: TravelerInput): Prisma.CustomerUpdateInput {
  const data: Prisma.CustomerUpdateInput = {};
  const put = <K extends keyof Prisma.CustomerUpdateInput>(k: K, v: Prisma.CustomerUpdateInput[K] | null | undefined) => {
    if (v != null && v !== "") data[k] = v;
  };
  put("firstNameEn", t.firstNameEn?.toUpperCase());
  put("lastNameEn", t.lastNameEn?.toUpperCase());
  put("gender", t.gender);
  put("citizenship", t.citizenship);
  put("foodPreference", t.food);
  put("medicalNotes", t.medical);

  const pk = passportKey(t.passportNumber);
  const newer = !c.passportExpires || !t.passportExpires || t.passportExpires >= c.passportExpires;
  if (pk && (pk === c.passportKey || newer)) {
    data.passportNumber = t.passportNumber;
    data.passportKey = pk;
    put("passportIssued", t.passportIssued);
    put("passportExpires", t.passportExpires);
    put("passportIssuePlace", t.passportIssuePlace);
  }
  if (t.birthDate) {
    const year = israelParts(t.birthDate).year;
    data.birthDate = t.birthDate;
    data.birthYear = year;
    if (!c.ageGroupManual) data.ageGroup = ageGroupFromBirthYear(year);
  }
  return data;
}

/**
 * Saves an order's travelers (replacing any saved before), links each to a customer card and copies
 * their details onto it. The buyer's emergency contact and extra phone / email go on the buyer's card.
 */
export async function saveOrderTravelers(input: {
  orderId: string;
  buyerId: string;
  travelers: TravelerInput[];
  emergencyName?: string | null;
  emergencyPhone?: string | null;
  landline?: string | null;
  email2?: string | null;
}) {
  const buyer = await db.customer.findUniqueOrThrow({ where: { id: input.buyerId } });
  const order = await db.order.findUniqueOrThrow({ where: { id: input.orderId }, include: { departure: { include: { trip: true } } } });

  const buyerData: Prisma.CustomerUpdateInput = {};
  if (input.emergencyName) buyerData.emergencyName = input.emergencyName;
  if (input.emergencyPhone) buyerData.emergencyPhone = input.emergencyPhone;
  if (input.landline && !buyer.landline) buyerData.landline = input.landline;
  if (input.email2 && !buyer.email2 && input.email2.toLowerCase() !== buyer.email1?.toLowerCase()) buyerData.email2 = input.email2;
  if (Object.keys(buyerData).length) await db.customer.update({ where: { id: buyer.id }, data: buyerData });

  const taken = new Set<string>();
  const rows: Prisma.OrderTravelerCreateManyInput[] = [];
  for (const [i, t] of input.travelers.entries()) {
    if (!t.firstName && !t.lastName) continue;
    const { customer, created } = await resolveCustomer(t, buyer, taken);
    taken.add(customer.id);
    const data = customerUpdate(customer, t);
    if (Object.keys(data).length) await db.customer.update({ where: { id: customer.id }, data });

    if (customer.id !== buyer.id) {
      const linked = await db.customerLink.findFirst({
        where: { OR: [{ fromId: buyer.id, toId: customer.id }, { fromId: customer.id, toId: buyer.id }] },
      });
      if (!linked) await db.customerLink.create({ data: { fromId: buyer.id, toId: customer.id, relation: COMPANION_RELATION } });
      if (!created) {
        await logInteraction({
          customerId: customer.id,
          type: "SYSTEM",
          body: `רשום/ה כנוסע/ת בהזמנה #${order.number} של ${buyer.firstName} ${buyer.lastName}: ${order.departure.trip.internalName}`,
          automatic: true,
        });
      }
    }

    rows.push({
      orderId: order.id,
      customerId: customer.id,
      position: i,
      firstName: t.firstName || customer.firstName,
      lastName: t.lastName,
      firstNameEn: t.firstNameEn?.toUpperCase() ?? null,
      lastNameEn: t.lastNameEn?.toUpperCase() ?? null,
      gender: t.gender,
      birthDate: t.birthDate,
      citizenship: t.citizenship,
      passportNumber: t.passportNumber,
      passportIssued: t.passportIssued,
      passportExpires: t.passportExpires,
      passportIssuePlace: t.passportIssuePlace,
      food: t.food,
      medical: t.medical,
      note: t.note,
      roomNo: t.roomNo,
      roomSize: t.roomSize,
      roomLevel: t.roomLevel,
      findRoommate: t.findRoommate,
      flightClass: t.flightClass,
      windowSeat: t.windowSeat,
      baggage: t.baggage,
      flightCancellation: t.flightCancellation,
      flightMeal: t.flightMeal,
    });
  }

  await db.$transaction([db.orderTraveler.deleteMany({ where: { orderId: order.id } }), db.orderTraveler.createMany({ data: rows })]);
  return rows.length;
}
