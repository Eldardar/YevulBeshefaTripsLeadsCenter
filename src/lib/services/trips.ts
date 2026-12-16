import { db } from "../db";
import { matchTrip } from "../trip-name";

// The CRM trip a website product name refers to
export async function findTripByName(name: string | null | undefined) {
  if (!name?.trim()) return null;
  const trips = await db.trip.findMany({ select: { id: true, internalName: true, publicName: true }, orderBy: { createdAt: "asc" } });
  const hit = matchTrip(name, trips);
  return hit ? db.trip.findUnique({ where: { id: hit.id } }) : null;
}
