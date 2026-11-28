import type { Prisma } from "@prisma/client";
import { db } from "../db";

// Registration status for every departure: registrants, seats taken / free
export async function departureStats(where: Prisma.DepartureWhereInput = {}) {
  const deps = await db.departure.findMany({
    where,
    orderBy: { startDate: "asc" },
    include: { trip: true, orders: { where: { status: { not: "CANCELED" } }, select: { participants: true, customerId: true } } },
  });
  return deps.map((d) => {
    const taken = d.orders.reduce((s, o) => s + o.participants, 0);
    return { ...d, taken, free: Math.max(0, d.capacity - taken), registrants: d.orders.length };
  });
}
