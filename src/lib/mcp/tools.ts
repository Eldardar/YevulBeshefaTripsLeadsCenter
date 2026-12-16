import type { Prisma } from "@prisma/client";
import { z } from "zod/v4";
import {
  AGE_GROUPS, CALL_OUTCOMES, DEPARTURE_STATUSES, DESTINATIONS, DOCUMENT_KINDS, EFFORT_LEVELS, INTERACTION_TYPES, INQUIRY_ACTIVE_DAYS, labelOf, LEAD_SOURCES,
  ORDER_CHANNELS, ORDER_STATUSES, PRESENCE, REQUIRED_DOCUMENTS, ROLES, stageDef, stageOf, STAGES, STATUSES, statusesOfStage, statusLabel, TRIP_TYPES, type Option, type StageKey,
} from "../constants";
import { db } from "../db";
import { formatPhone } from "../phone";
import { customerWhere } from "../queries/customers";
import { orderWhere } from "../queries/orders";
import { departureStats } from "../queries/trips";
import { addDays, monthStart, parseLocalInput, startOfIsraelDay, toDateInput, toLocalInput } from "../time";

// Read-only tools of the Claude connector (src/app/api/mcp). None of them writes. Queries select fields explicitly where
// a record holds passport, medical, document or password data, so those never leave the CRM.

export class ToolInputError extends Error {}

type Tool = { name: string; title: string; description: string; input: z.ZodObject; run: (input: never, origin: string) => Promise<unknown> };
const tool = <S extends z.ZodObject>(t: { name: string; title: string; description: string; input: S; run: (input: z.output<S>, origin: string) => Promise<unknown> }) => t as unknown as Tool;

// ── Inputs ──
const keys = (list: { key: string }[]) => z.enum(list.map((o) => o.key) as [string, ...string[]]);
const legend = (list: { key: string; label: string }[]) => list.map((o) => `${o.key}=${o.label}`).join(", ");
const day = z.string().refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && toDateInput(parseLocalInput(v)) === v, "Expected a real date as YYYY-MM-DD").describe("YYYY-MM-DD, Israel time");
const paging = {
  limit: z.number().int().min(1).max(100).default(25),
  offset: z.number().int().min(0).default(0),
};
const ownerId = z.string().describe('Rep id from list_team, or "none" for unassigned');
/** Both ends included, in Israel days. */
const dayRange = (from?: string, to?: string) =>
  from || to ? { ...(from && { gte: parseLocalInput(from)! }), ...(to && { lt: startOfIsraelDay(addDays(parseLocalInput(to)!, 1.5)) }) } : undefined;

// ── Output ──
const TEXT_MAX = 600;
/** Free text: shortened, with digit runs that look like a passport, ID or card number hidden. */
export function cleanText(v: string | null | undefined): string | undefined {
  if (!v?.trim()) return undefined;
  const s = v
    .trim()
    .replace(/(?<![\d+])\d(?:[ -]?\d){12,18}(?!\d)/g, "[מספר הוסתר]")
    .replace(/(?<![\d+-])[A-Za-z]{0,2}\d{7,9}(?![\d-])/g, "[מספר הוסתר]");
  return s.length > TEXT_MAX ? `${s.slice(0, TEXT_MAX)}…` : s;
}
const fullName = (c: { firstName: string; lastName: string }) => `${c.firstName} ${c.lastName}`.trim();
const labels = (list: Option[], values: string[]) => values.map((v) => labelOf(list, v));
const page = <T>(total: number, offset: number, items: T[]) => ({ total, offset, returned: items.length, hasMore: offset + items.length < total, items });

const person = { select: { id: true, number: true, firstName: true, lastName: true, mobile1: true } } as const;
type Person = { id: string; number: number; firstName: string; lastName: string; mobile1: string | null };
const personOut = (c: Person, origin: string) => ({ id: c.id, number: c.number, name: fullName(c), phone: formatPhone(c.mobile1) || undefined, url: `${origin}/customers/${c.id}` });

const inquiryInclude = { owner: { select: { name: true } }, trips: { select: { internalName: true } } } as const;
type InquiryRow = Prisma.InquiryGetPayload<{ include: typeof inquiryInclude }>;
const inquiryOut = (i: InquiryRow) => ({
  id: i.id,
  stage: stageDef(stageOf(i.status)).label,
  status: i.status,
  statusLabel: statusLabel(i.status),
  statusSince: toLocalInput(i.statusAt),
  owner: i.owner?.name,
  source: labelOf(LEAD_SOURCES, i.source),
  sourceDetail: cleanText(i.sourceDetail),
  trips: i.trips.map((t) => t.internalName),
  destinations: labels(DESTINATIONS, i.destinations),
  message: cleanText(i.message),
  createdAt: toLocalInput(i.createdAt),
});

const taskInclude = { assignee: { select: { name: true } }, customer: person } as const;
type TaskRow = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;
const taskOut = (t: TaskRow, now: Date) => ({
  id: t.id,
  dueAt: toLocalInput(t.dueAt),
  overdue: t.status === "OPEN" && t.dueAt < now,
  status: t.status,
  assignee: t.assignee?.name,
  note: cleanText(t.note),
});

const orderInclude = {
  customer: person,
  createdBy: { select: { name: true } },
  departure: { select: { id: true, startDate: true, currency: true, trip: { select: { internalName: true } } } },
  documents: { select: { kind: true } },
} as const;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;
const orderOut = (o: OrderRow) => ({
  id: o.id,
  number: o.number,
  status: labelOf(ORDER_STATUSES, o.status),
  trip: o.departure.trip.internalName,
  departureId: o.departure.id,
  departureDate: toDateInput(o.departure.startDate),
  participants: o.participants,
  currency: o.departure.currency,
  totalAmount: o.totalAmount,
  paidAmount: o.paidAmount,
  balance: o.status === "CANCELED" ? 0 : o.totalAmount - o.paidAmount,
  channel: labelOf(ORDER_CHANNELS, o.channel),
  createdBy: o.createdBy?.name,
  missingDocuments: o.status === "CANCELED" ? [] : REQUIRED_DOCUMENTS.filter((k) => !o.documents.some((d) => d.kind === k)).map((k) => labelOf(DOCUMENT_KINDS, k)),
  specialRequests: cleanText(o.specialRequests),
  createdAt: toLocalInput(o.createdAt),
});

const unpaid = () => ({ paidAmount: { lt: db.order.fields.totalAmount } });
async function balances(where: Prisma.OrderWhereInput) {
  const rows = await db.order.findMany({ where, select: { totalAmount: true, paidAmount: true, departure: { select: { currency: true } } } });
  const sums: Record<string, { total: number; paid: number; balance: number }> = {};
  for (const o of rows) {
    const s = (sums[o.departure.currency] ??= { total: 0, paid: 0, balance: 0 });
    s.total += o.totalAmount;
    s.paid += o.paidAmount;
    s.balance += o.totalAmount - o.paidAmount;
  }
  return sums;
}

const departureOut = (d: Awaited<ReturnType<typeof departureStats>>[number]) => ({
  id: d.id,
  trip: d.trip.internalName,
  startDate: toDateInput(d.startDate),
  endDate: toDateInput(d.endDate) || undefined,
  status: labelOf(DEPARTURE_STATUSES, d.status),
  capacity: d.capacity,
  seatsTaken: d.taken,
  seatsFree: d.free,
  orders: d.registrants,
  price: d.price,
  currency: d.currency,
  guide: d.guideName ?? undefined,
});

// Incoming customer contact, as on the CRM dashboard
const INCOMING = ["WHATSAPP", "SMS", "EMAIL", "CALL", "FORM"];
const stoppedRegistration = { completedAt: null, orderId: null } as const;

const TOOLS: Tool[] = [
  tool({
    name: "get_overview",
    title: "תמונת מצב",
    description: "What needs attention across the whole team right now: overdue and today's tasks, untreated new leads, active pipeline, orders this month, unpaid balances and the next departures.",
    input: z.object({}),
    run: async () => {
      const now = new Date();
      const tomorrow = startOfIsraelDay(addDays(startOfIsraelDay(now), 1.5));
      const active = [...statusesOfStage("NEW"), ...statusesOfStage("PROCESS")].map((s) => s.key);
      const notCanceled = { status: { not: "CANCELED" } };
      const [overdue, today, newLeads, unassigned, pipeline, incoming, orders, unpaidCount, unpaidSums, stopped, departures] = await Promise.all([
        db.task.count({ where: { status: "OPEN", dueAt: { lt: now } } }),
        db.task.count({ where: { status: "OPEN", dueAt: { gte: now, lt: tomorrow } } }),
        db.inquiry.count({ where: { status: "NEW" } }),
        db.inquiry.count({ where: { ownerId: null, closedAt: null, status: { in: active } } }),
        db.inquiry.count({ where: { closedAt: null, status: { in: active } } }),
        db.interaction.count({ where: { direction: "IN", type: { in: INCOMING }, createdAt: { gte: addDays(now, -3) } } }),
        db.order.count({ where: { ...notCanceled, createdAt: { gte: monthStart(now) } } }),
        db.order.count({ where: { ...notCanceled, ...unpaid() } }),
        balances({ ...notCanceled, ...unpaid() }),
        db.checkoutProgress.count({ where: { ...stoppedRegistration, updatedAt: { gte: addDays(now, -7), lt: addDays(now, -1 / 48) } } }),
        departureStats({ status: { in: ["OPEN", "SOLD_OUT"] }, startDate: { gte: startOfIsraelDay(now), lt: addDays(now, 45) } }),
      ]);
      return {
        now: toLocalInput(now),
        tasks: { overdue, restOfToday: today },
        leads: { newUntreated: newLeads, activeInPipeline: pipeline, activeWithoutOwner: unassigned },
        incomingLast3Days: incoming,
        stoppedWebsiteRegistrationsLast7Days: stopped,
        orders: { thisMonth: orders, unpaid: unpaidCount, unpaidByCurrency: unpaidSums },
        departuresNext45Days: departures.map(departureOut),
      };
    },
  }),
  tool({
    name: "search_customers",
    title: "חיפוש לקוחות",
    description: "Finds customers by name, phone, email or city, and by filters. Newest first. Use get_customer for the full card, or when you have the customer number.",
    input: z.object({
      query: z.string().max(100).optional().describe("Name, phone, email or city"),
      stage: keys(STAGES).optional().describe(`Has an inquiry in this stage: ${legend(STAGES)}`),
      ownerId: ownerId.optional(),
      destination: keys(DESTINATIONS).optional().describe(legend(DESTINATIONS)),
      tripType: keys(TRIP_TYPES).optional().describe(legend(TRIP_TYPES)),
      ageGroup: keys(AGE_GROUPS).optional().describe(legend(AGE_GROUPS)),
      active: z.boolean().optional().describe(`true: has an inquiry from the last ${INQUIRY_ACTIVE_DAYS} days; false: has none`),
      ...paging,
    }),
    run: async (i, origin) => {
      const where = customerWhere(
        { q: i.query?.trim(), stage: i.stage, owner: i.ownerId, destination: i.destination, tripType: i.tripType, ageGroup: i.ageGroup, active: i.active === undefined ? undefined : i.active ? "yes" : "no" },
        "",
      );
      const [total, rows] = await Promise.all([
        db.customer.count({ where }),
        db.customer.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: i.offset,
          take: i.limit,
          select: {
            ...person.select, email1: true, city: true, createdAt: true, owner: { select: { name: true } },
            inquiries: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true } },
            _count: { select: { orders: { where: { status: { not: "CANCELED" } } } } },
          },
        }),
      ]);
      return page(total, i.offset, rows.map((c) => ({
        ...personOut(c, origin),
        email: c.email1 ?? undefined,
        city: c.city ?? undefined,
        owner: c.owner?.name,
        latestInquiryStatus: c.inquiries[0] && statusLabel(c.inquiries[0].status),
        orders: c._count.orders,
        createdAt: toLocalInput(c.createdAt),
      })));
    },
  }),
  tool({
    name: "get_customer",
    title: "כרטיס לקוח",
    description: "One customer's card: contact details, profile, inquiries, open tasks, orders and recent history (notes, calls, messages). Give id or number. Passport, medical details and documents are not included.",
    input: z.object({
      id: z.string().optional(),
      number: z.number().int().min(1).max(2_147_483_647).optional().describe("Customer number"),
      historyLimit: z.number().int().min(0).max(100).default(30),
    }),
    run: async (i, origin) => {
      if (!i.id && !i.number) throw new ToolInputError("Give id or number");
      const c = await db.customer.findUnique({
        where: i.id ? { id: i.id } : { number: i.number! },
        select: {
          ...person.select, mobile2: true, landline: true, email1: true, email2: true, city: true, ageGroup: true, sorted: true, tripTypes: true, effortLevels: true, organizedTripBefore: true,
          recentTrails: true, consentEmail: true, consentSms: true, consentWhatsapp: true, blocked: true, source: true, createdAt: true, owner: { select: { name: true } },
          inquiries: { orderBy: { createdAt: "desc" }, take: 20, include: inquiryInclude },
          tasks: { where: { status: "OPEN" }, orderBy: { dueAt: "asc" }, take: 20, include: taskInclude },
          orders: { orderBy: { createdAt: "desc" }, take: 20, include: orderInclude },
          listMembers: { select: { list: { select: { name: true } } } },
          interactions: { orderBy: { createdAt: "desc" }, take: i.historyLimit, select: { type: true, direction: true, callOutcome: true, subject: true, body: true, important: true, automatic: true, createdAt: true, author: { select: { name: true } } } },
        },
      });
      if (!c) throw new ToolInputError("Customer not found");
      const now = new Date();
      return {
        ...personOut(c, origin),
        otherPhones: [c.mobile2, c.landline].filter(Boolean).map(formatPhone),
        emails: [c.email1, c.email2].filter(Boolean),
        city: c.city ?? undefined,
        owner: c.owner?.name,
        source: labelOf(LEAD_SOURCES, c.source),
        createdAt: toLocalInput(c.createdAt),
        profile: {
          sorted: c.sorted,
          ageGroup: labelOf(AGE_GROUPS, c.ageGroup),
          tripTypes: labels(TRIP_TYPES, c.tripTypes),
          effortLevels: labels(EFFORT_LEVELS, c.effortLevels),
          recentTrails: cleanText(c.recentTrails),
          organizedTripBefore: cleanText(c.organizedTripBefore),
        },
        mailingConsent: { email: c.consentEmail, sms: c.consentSms, whatsapp: c.consentWhatsapp, blocked: c.blocked },
        lists: c.listMembers.map((m) => m.list.name),
        inquiries: c.inquiries.map(inquiryOut),
        openTasks: c.tasks.map((t) => taskOut(t, now)),
        orders: c.orders.map(orderOut),
        history: c.interactions.map((x) => ({
          at: toLocalInput(x.createdAt),
          type: labelOf(INTERACTION_TYPES, x.type),
          direction: x.direction ?? undefined,
          callOutcome: x.callOutcome ? labelOf(CALL_OUTCOMES, x.callOutcome) : undefined,
          author: x.author?.name,
          automatic: x.automatic || undefined,
          important: x.important || undefined,
          subject: cleanText(x.subject),
          text: cleanText(x.body),
        })),
      };
    },
  }),
  tool({
    name: "list_leads",
    title: "לידים ופניות",
    description: "Inquiries (leads) with their pipeline stage, status, owner and trips of interest. Newest first; also returns the count per status for the same filters.",
    input: z.object({
      stage: keys(STAGES).optional().describe(legend(STAGES)),
      status: keys(STATUSES).optional().describe(`Exact status (NEW = untreated). ${STATUSES.map((s) => `${s.key}=${s.label}`).join(", ")}`),
      ownerId: ownerId.optional(),
      source: keys(LEAD_SOURCES).optional().describe(legend(LEAD_SOURCES)),
      createdFrom: day.optional(),
      createdTo: day.optional(),
      ...paging,
    }),
    run: async (i, origin) => {
      const where: Prisma.InquiryWhereInput = {
        status: i.status ?? (i.stage ? { in: statusesOfStage(i.stage as StageKey).map((s) => s.key) } : undefined),
        ownerId: i.ownerId === "none" ? null : i.ownerId,
        source: i.source,
        createdAt: dayRange(i.createdFrom, i.createdTo),
      };
      const [counts, rows] = await Promise.all([
        db.inquiry.groupBy({ by: ["status"], where, _count: true }),
        db.inquiry.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: i.offset, take: i.limit, include: { ...inquiryInclude, customer: person } }),
      ]);
      return {
        countByStatus: counts.map((c) => ({ status: c.status, label: statusLabel(c.status), stage: stageDef(stageOf(c.status)).label, count: c._count })),
        ...page(counts.reduce((s, c) => s + c._count, 0), i.offset, rows.map((r) => ({ ...inquiryOut(r), customer: personOut(r.customer, origin) }))),
      };
    },
  }),
  tool({
    name: "list_tasks",
    title: "תזכורות ומשימות",
    description: "Follow-up tasks of the team, with due time, assignee and customer.",
    input: z.object({
      range: z.enum(["overdue", "today", "week", "all"]).default("all").describe("overdue: past due; today: due by the end of today, overdue included; week: due in the next 7 days, overdue included"),
      status: z.enum(["OPEN", "DONE", "CANCELED"]).default("OPEN"),
      assigneeId: ownerId.optional(),
      ...paging,
    }),
    run: async (i, origin) => {
      const now = new Date();
      const before = { overdue: now, today: startOfIsraelDay(addDays(startOfIsraelDay(now), 1.5)), week: addDays(now, 7), all: undefined }[i.range];
      const where: Prisma.TaskWhereInput = { status: i.status, assigneeId: i.assigneeId === "none" ? null : i.assigneeId, dueAt: before && { lt: before } };
      const [total, rows] = await Promise.all([
        db.task.count({ where }),
        db.task.findMany({ where, orderBy: [{ dueAt: i.status === "OPEN" ? "asc" : "desc" }, { id: "asc" }], skip: i.offset, take: i.limit, include: taskInclude }),
      ]);
      return page(total, i.offset, rows.map((t) => ({ ...taskOut(t, now), customer: personOut(t.customer, origin) })));
    },
  }),
  tool({
    name: "list_orders",
    title: "הזמנות ותשלומים",
    description: "Orders with trip, date, participants, amounts, unpaid balance and missing documents. Also returns totals per currency for all matching orders. Canceled orders appear only when asked for by status.",
    input: z.object({
      status: keys(ORDER_STATUSES).optional().describe(legend(ORDER_STATUSES)),
      departureId: z.string().optional().describe("From list_departures"),
      unpaidOnly: z.boolean().default(false).describe("Only orders with a balance left to pay"),
      createdFrom: day.optional(),
      createdTo: day.optional(),
      departureFrom: day.optional(),
      departureTo: day.optional(),
      ...paging,
    }),
    run: async (i, origin) => {
      const startDate = dayRange(i.departureFrom, i.departureTo);
      const where: Prisma.OrderWhereInput = {
        ...orderWhere({ status: i.status, departure: i.departureId }),
        ...(i.unpaidOnly && unpaid()),
        createdAt: dayRange(i.createdFrom, i.createdTo),
        ...(startDate && { departure: { startDate } }),
      };
      const [total, totals, rows] = await Promise.all([
        db.order.count({ where }),
        balances(where),
        db.order.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: i.offset, take: i.limit, include: orderInclude }),
      ]);
      return { totalsByCurrency: totals, ...page(total, i.offset, rows.map((o) => ({ ...orderOut(o), customer: personOut(o.customer, origin) }))) };
    },
  }),
  tool({
    name: "list_departures",
    title: "תאריכי טיול",
    description: "Trip departures with price, capacity, seats taken and seats free. From today onward unless from is given. Soonest first.",
    input: z.object({
      from: day.optional(),
      to: day.optional(),
      status: keys(DEPARTURE_STATUSES).optional().describe(legend(DEPARTURE_STATUSES)),
      trip: z.string().max(100).optional().describe("Part of the trip name"),
      ...paging,
    }),
    run: async (i, origin) => {
      const where: Prisma.DepartureWhereInput = {
        startDate: dayRange(i.from ?? toDateInput(new Date()), i.to),
        status: i.status,
        trip: i.trip ? { internalName: { contains: i.trip, mode: "insensitive" } } : undefined,
      };
      const rows = await departureStats(where);
      return page(rows.length, i.offset, rows.slice(i.offset, i.offset + i.limit).map((d) => ({ ...departureOut(d), url: `${origin}/trips/${d.tripId}` })));
    },
  }),
  tool({
    name: "list_incoming_messages",
    title: "הודעות נכנסות",
    description: "Recent incoming contact from customers: WhatsApp, SMS, email, calls (missed ones included) and forms. Newest first.",
    input: z.object({
      days: z.number().int().min(1).max(60).default(3),
      type: z.enum(INCOMING as [string, ...string[]]).optional(),
      ...paging,
    }),
    run: async (i, origin) => {
      const where: Prisma.InteractionWhereInput = { direction: "IN", type: i.type ?? { in: INCOMING }, createdAt: { gte: addDays(new Date(), -i.days) } };
      const [total, rows] = await Promise.all([
        db.interaction.count({ where }),
        db.interaction.findMany({
          where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: i.offset, take: i.limit,
          select: { type: true, callOutcome: true, subject: true, body: true, createdAt: true, customer: { select: { ...person.select, owner: { select: { name: true } } } } },
        }),
      ]);
      return page(total, i.offset, rows.map((m) => ({
        at: toLocalInput(m.createdAt),
        type: labelOf(INTERACTION_TYPES, m.type),
        callOutcome: m.callOutcome ? labelOf(CALL_OUTCOMES, m.callOutcome) : undefined,
        subject: cleanText(m.subject),
        text: cleanText(m.body),
        customer: { ...personOut(m.customer, origin), owner: m.customer.owner?.name },
      })));
    },
  }),
  tool({
    name: "list_stopped_registrations",
    title: "הרשמות שלא הושלמו",
    description: "Website registrations that were started but not finished (no progress for 30 minutes and no order), with the step where they stopped. Most recent first.",
    input: z.object({ days: z.number().int().min(1).max(90).default(14), ...paging }),
    run: async (i, origin) => {
      const now = new Date();
      const where: Prisma.CheckoutProgressWhereInput = { ...stoppedRegistration, updatedAt: { gte: addDays(now, -i.days), lt: addDays(now, -1 / 48) } };
      const [total, rows] = await Promise.all([
        db.checkoutProgress.count({ where }),
        db.checkoutProgress.findMany({
          where, orderBy: [{ updatedAt: "desc" }, { id: "asc" }], skip: i.offset, take: i.limit,
          select: { tripName: true, departureDate: true, step: true, stepLabel: true, createdAt: true, updatedAt: true, customer: person },
        }),
      ]);
      return page(total, i.offset, rows.map((r) => ({
        trip: r.tripName,
        departureDate: r.departureDate,
        step: r.step,
        stepLabel: r.stepLabel,
        startedAt: toLocalInput(r.createdAt),
        lastProgressAt: toLocalInput(r.updatedAt),
        customer: r.customer && personOut(r.customer, origin),
      })));
    },
  }),
  tool({
    name: "list_team",
    title: "צוות",
    description: "Active CRM users with their id (for the owner and assignee filters), role, presence and open workload.",
    input: z.object({}),
    run: async () => {
      const now = new Date();
      const active = [...statusesOfStage("NEW"), ...statusesOfStage("PROCESS")].map((s) => s.key);
      const users = await db.user.findMany({
        where: { active: true },
        orderBy: { name: "asc" },
        select: {
          id: true, name: true, role: true, presence: true, lastSeenAt: true, receivesLeads: true,
          _count: { select: { tasksAssigned: { where: { status: "OPEN", dueAt: { lt: now } } }, inquiries: { where: { closedAt: null, status: { in: active } } } } },
        },
      });
      return users.map((u) => ({
        id: u.id,
        name: u.name,
        role: labelOf(ROLES, u.role),
        presence: labelOf(PRESENCE, u.presence),
        lastSeenAt: toLocalInput(u.lastSeenAt) || undefined,
        receivesLeads: u.receivesLeads,
        overdueTasks: u._count.tasksAssigned,
        activeLeads: u._count.inquiries,
      }));
    },
  }),
];

export function listTools() {
  return TOOLS.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: z.toJSONSchema(t.input, { io: "input" }),
    annotations: { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }));
}

export async function callTool(name: string, args: unknown, origin: string) {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) throw new ToolInputError(`Unknown tool: ${name}`);
  // Strict: a misspelled filter must not silently return everything
  const input = t.input.strict().safeParse(args ?? {});
  if (!input.success) {
    const problems = input.error.issues.map((e) => (e.code === "unrecognized_keys" ? `unknown ${e.keys.join(", ")}` : `${e.path.join(".") || "input"}: ${e.code === "custom" ? e.message : e.code}`));
    throw new ToolInputError(`Invalid arguments (${problems.join("; ")}). Allowed: ${Object.keys(t.input.shape).join(", ") || "none"}`);
  }
  return t.run(input.data as never, origin);
}
