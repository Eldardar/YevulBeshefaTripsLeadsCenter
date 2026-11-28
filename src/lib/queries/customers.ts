import type { Prisma } from "@prisma/client";
import { statusesOfStage, type StageKey } from "../constants";
import { phoneKey } from "../phone";
import { addDays } from "../time";

export type CustomerFilters = {
  q?: string;
  stage?: string;
  status?: string;
  owner?: string;
  source?: string;
  destination?: string;
  tripType?: string;
  effort?: string;
  ageGroup?: string;
  sorted?: string;
  interestTrip?: string;
  purchasedTrip?: string;
  active?: string;
  consent?: string;
  list?: string;
};

export const FILTER_KEYS: (keyof CustomerFilters)[] = [
  "q", "stage", "status", "owner", "source", "destination", "tripType", "effort", "ageGroup", "sorted", "interestTrip", "purchasedTrip", "active", "consent", "list",
];

export function parseFilters(sp: Record<string, string | string[] | undefined>): CustomerFilters {
  const f: CustomerFilters = {};
  for (const k of FILTER_KEYS) {
    const v = sp[k];
    const s = Array.isArray(v) ? v[0] : v;
    if (s) f[k] = s;
  }
  return f;
}

export function customerWhere(f: CustomerFilters, currentUserId: string): Prisma.CustomerWhereInput {
  const and: Prisma.CustomerWhereInput[] = [];
  if (f.q) {
    const q = f.q.trim();
    const or: Prisma.CustomerWhereInput[] = [
      { firstName: { contains: q, mode: "insensitive" } },
      { lastName: { contains: q, mode: "insensitive" } },
      { emailKeys: { has: q.toLowerCase() } },
      { email1: { contains: q, mode: "insensitive" } },
      { city: { contains: q, mode: "insensitive" } },
    ];
    const parts = q.split(/\s+/);
    if (parts.length >= 2) {
      or.push({ AND: [{ firstName: { contains: parts[0], mode: "insensitive" } }, { lastName: { contains: parts.slice(1).join(" "), mode: "insensitive" } }] });
    }
    const pk = phoneKey(q);
    if (pk) or.push({ phoneKeys: { has: pk } });
    const digits = q.replace(/\D/g, "");
    if (digits.length >= 4 && digits.length < 9) {
      or.push({ mobile1: { contains: digits } });
      if (/^\d+$/.test(q) && q.length <= 7) or.push({ number: parseInt(q, 10) });
    }
    and.push({ OR: or });
  }
  const inq: Prisma.InquiryWhereInput = {};
  if (f.status) inq.status = f.status;
  else if (f.stage) inq.status = { in: statusesOfStage(f.stage as StageKey).map((s) => s.key) };
  if (f.destination) inq.destinations = { has: f.destination };
  if (f.interestTrip) inq.trips = { some: { id: f.interestTrip } };
  if (f.active === "yes") inq.createdAt = { gte: addDays(new Date(), -60) };
  if (Object.keys(inq).length) and.push({ inquiries: { some: inq } });
  if (f.active === "no") and.push({ inquiries: { none: { createdAt: { gte: addDays(new Date(), -60) } } } });

  if (f.owner === "me") and.push({ ownerId: currentUserId });
  else if (f.owner === "none") and.push({ ownerId: null });
  else if (f.owner) and.push({ ownerId: f.owner });
  if (f.source) and.push({ source: f.source });
  if (f.tripType) and.push({ tripTypes: { has: f.tripType } });
  if (f.effort) and.push({ effortLevels: { has: f.effort } });
  if (f.ageGroup) and.push({ ageGroup: f.ageGroup });
  if (f.sorted === "yes") and.push({ sorted: true });
  if (f.sorted === "no") and.push({ sorted: false });
  if (f.purchasedTrip) and.push({ orders: { some: { status: { not: "CANCELED" }, departure: { tripId: f.purchasedTrip } } } });
  if (f.consent === "EMAIL") and.push({ consentEmail: true, blocked: false });
  if (f.consent === "SMS") and.push({ consentSms: true, blocked: false });
  if (f.consent === "WHATSAPP") and.push({ consentWhatsapp: true, blocked: false });
  if (f.consent === "BLOCKED") and.push({ blocked: true });
  if (f.list) and.push({ listMembers: { some: { listId: f.list } } });
  return and.length ? { AND: and } : {};
}

export function filtersToQuery(f: CustomerFilters, extra: Record<string, string> = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, ...extra })) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
}
