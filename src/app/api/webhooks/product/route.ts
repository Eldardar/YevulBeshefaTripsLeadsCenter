import { db } from "@/lib/db";
import { webhookHandler, s } from "@/lib/webhooks";
import { DESTINATIONS, EFFORT_LEVELS, TRIP_TYPES } from "@/lib/constants";
import { syncDepartureStatus } from "@/lib/services/orders";

/**
 * New trip date published on the website → new product (departure).
 * Body: { externalId, tripName, destination?, tripType?, effortLevel?, startDate, endDate?, capacity?, price? }
 */
export const POST = webhookHandler("product", async (body) => {
  const tripName = s(body.tripName);
  const startDate = new Date(String(body.startDate ?? ""));
  if (!tripName || isNaN(startDate.getTime())) throw new Error("tripName and startDate are required");
  const pickKey = (list: { key: string; label: string }[], v: unknown, d: string) => list.find((o) => o.key === v || o.label === v)?.key ?? d;
  let trip = await db.trip.findFirst({ where: { OR: [{ internalName: tripName }, { publicName: tripName }] } });
  if (!trip) {
    trip = await db.trip.create({
      data: {
        internalName: tripName,
        publicName: tripName,
        destination: pickKey(DESTINATIONS, body.destination, "ISRAEL"),
        tripType: pickKey(TRIP_TYPES, body.tripType, "TREKKING"),
        effortLevel: pickKey(EFFORT_LEVELS, body.effortLevel, "03"),
        url: s(body.url),
      },
    });
  }
  const data = {
    tripId: trip.id,
    startDate,
    endDate: body.endDate ? new Date(String(body.endDate)) : null,
    capacity: Number(body.capacity ?? 20) || 20,
    price: Number(body.price ?? 0) || 0,
  };
  const externalId = s(body.externalId);
  const dep = externalId
    ? await db.departure.upsert({ where: { externalId }, create: { ...data, externalId }, update: data })
    : await db.departure.create({ data });
  await syncDepartureStatus(dep.id);
  return { tripId: trip.id, departureId: dep.id };
});
