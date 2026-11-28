import { db } from "../db";
import { logInteraction } from "./timeline";
import { enrollInSequence } from "./sequences";

export async function ensureAutoList(autoKey: string, name: string, description?: string) {
  return db.list.upsert({
    where: { autoKey },
    create: { autoKey, name, description },
    update: {},
  });
}

export async function addToList(listId: string, customerId: string, authorId?: string | null) {
  const existing = await db.listMember.findUnique({ where: { listId_customerId: { listId, customerId } } });
  if (existing) return existing;
  const member = await db.listMember.create({ data: { listId, customerId }, include: { list: true } });
  await logInteraction({
    customerId,
    type: "LIST",
    body: `נוסף לרשימה: ${member.list.name}`,
    automatic: !authorId,
    authorId,
  });
  const sequences = await db.sequence.findMany({ where: { triggerListId: listId, active: true } });
  for (const s of sequences) await enrollInSequence(s.id, customerId);
  return member;
}

export async function removeFromList(listId: string, customerId: string, authorId?: string | null) {
  const existing = await db.listMember.findUnique({
    where: { listId_customerId: { listId, customerId } },
    include: { list: true },
  });
  if (!existing) return;
  await db.listMember.delete({ where: { id: existing.id } });
  await logInteraction({
    customerId,
    type: "LIST",
    body: `הוסר מרשימה: ${existing.list.name}`,
    automatic: !authorId,
    authorId,
  });
  await db.sequenceEnrollment.updateMany({
    where: { customerId, status: "ACTIVE", sequence: { triggerListId: listId, stopOnListExit: true } },
    data: { status: "STOPPED" },
  });
}

export async function addToAutoList(autoKey: string, name: string, customerId: string, authorId?: string | null) {
  const list = await ensureAutoList(autoKey, name);
  return addToList(list.id, customerId, authorId);
}

export async function removeFromAutoList(autoKey: string, customerId: string, authorId?: string | null) {
  const list = await db.list.findUnique({ where: { autoKey } });
  if (list) await removeFromList(list.id, customerId, authorId);
}

export const AUTO_LISTS = {
  newLeads: { key: "new-leads", name: "לידים חדשים (חימום ליד)" },
  tripInterest: (tripId: string, tripName: string) => ({ key: `trip-interest:${tripId}`, name: `מתעניינים: ${tripName}` }),
  tripRegistered: (tripId: string, tripName: string) => ({ key: `trip-registered:${tripId}`, name: `נרשמים: ${tripName}` }),
  departureTravelers: (depId: string, label: string) => ({ key: `departure:${depId}`, name: `מטיילים: ${label}` }),
  tripReturned: (tripId: string, tripName: string) => ({ key: `trip-returned:${tripId}`, name: `חזרו מטיול: ${tripName}` }),
};
