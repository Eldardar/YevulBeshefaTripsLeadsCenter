import { db } from "../db";

// Round-robin: the active rep who received a lead longest ago gets the next one.
export async function pickNextRep(): Promise<string | null> {
  const reps = await db.user.findMany({
    where: { active: true, receivesLeads: true, role: "SALES" },
    orderBy: [{ lastLeadAssignedAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
    take: 1,
  });
  const rep = reps[0];
  if (!rep) return null;
  await db.user.update({ where: { id: rep.id }, data: { lastLeadAssignedAt: new Date() } });
  return rep.id;
}
