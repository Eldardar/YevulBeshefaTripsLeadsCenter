import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { DOCUMENT_STATUS_SELECT } from "../documents";

export type OrderFilters = { trip?: string; departure?: string; status?: string; channel?: string };

export function orderWhere(f: OrderFilters): Prisma.OrderWhereInput {
  const w: Prisma.OrderWhereInput = {};
  if (f.departure) w.departureId = f.departure;
  else if (f.trip) w.departure = { tripId: f.trip };
  if (f.status) w.status = f.status;
  else w.status = { not: "CANCELED" };
  if (f.channel) w.channel = f.channel;
  return w;
}

export function loadOrders(f: OrderFilters) {
  return db.order.findMany({
    where: orderWhere(f),
    orderBy: [{ departure: { startDate: "desc" } }, { createdAt: "desc" }],
    include: {
      customer: true,
      createdBy: true,
      departure: { include: { trip: true } },
      ...DOCUMENT_STATUS_SELECT,
    },
  });
}
