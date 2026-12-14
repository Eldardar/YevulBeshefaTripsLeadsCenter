import { db } from "../db";
import { customerKeys, emailKey, phoneKey } from "../phone";
import { getSettings } from "../settings";
import { renderTemplate } from "../templates";
import { addDays, addMinutes } from "../time";
import { nextDayAtHour, nextWorkingTime } from "../workhours";
import { ageGroupFromBirthYear } from "../age";
import { pickNextRep } from "./assignment";
import { logInteraction } from "./timeline";
import { createTask } from "./tasks";
import { addToAutoList, AUTO_LISTS } from "./lists";
import { scheduleMessage, templateVars } from "./outbound";
import { customerName, notify } from "./notifications";
import { labelOf, LEAD_SOURCES } from "../constants";

export async function findCustomerByContact(phone?: string | null, email?: string | null) {
  const pk = phoneKey(phone);
  if (pk) {
    const c = await db.customer.findFirst({ where: { phoneKeys: { has: pk } }, orderBy: { createdAt: "asc" } });
    if (c) return c;
  }
  const ek = emailKey(email);
  if (ek) {
    const c = await db.customer.findFirst({ where: { emailKeys: { has: ek } }, orderBy: { createdAt: "asc" } });
    if (c) return c;
  }
  return null;
}

export type LeadInput = {
  firstName: string;
  lastName?: string;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  birthYear?: number | null;
  source: string;
  sourceDetail?: string | null;
  message?: string | null;
  tripId?: string | null;
  destinations?: string[];
  howHeard?: string[];
  consentEmail?: boolean;
  consentSms?: boolean;
  consentWhatsapp?: boolean;
  // Skip welcome message / questionnaire reminder (e.g. manual entry by a rep on the phone)
  silent?: boolean;
  // Website lead asking about a specific trip: send that trip's details message
  sendTripDetails?: boolean;
  // No "new lead" call task / notification now: the caller follows up later (a registration still being filled in)
  deferFollowUp?: boolean;
  ownerId?: string | null;
  authorId?: string | null;
};

// "ליד חדש / מעדכן פרטים": open or update a customer card with an inquiry and product.
export async function intakeLead(input: LeadInput) {
  const s = await getSettings();
  let customer = await findCustomerByContact(input.phone, input.email);
  const isNewCustomer = !customer;

  if (!customer) {
    const ownerId = input.ownerId ?? (await pickNextRep());
    const base = {
      firstName: input.firstName.trim() || "ללא שם",
      lastName: input.lastName?.trim() ?? "",
      mobile1: input.phone ?? null,
      email1: input.email?.trim() ?? null,
    };
    customer = await db.customer.create({
      data: {
        ...base,
        ...customerKeys(base),
        city: input.city ?? null,
        birthYear: input.birthYear ?? null,
        ageGroup: ageGroupFromBirthYear(input.birthYear),
        source: input.source,
        ownerId,
        consentEmail: !!input.consentEmail,
        consentSms: !!input.consentSms,
        consentWhatsapp: !!input.consentWhatsapp,
      },
    });
    await logInteraction({
      customerId: customer.id,
      type: "SYSTEM",
      body: "נפתח כרטיס לקוח חדש",
      automatic: !input.authorId,
      authorId: input.authorId,
    });
  } else {
    // Update details: fill blanks, add a second phone / email, upgrade consent
    const data: Record<string, unknown> = {};
    const pk = phoneKey(input.phone);
    if (pk && !customer.phoneKeys.includes(pk)) {
      if (!customer.mobile1) data.mobile1 = input.phone;
      else if (!customer.mobile2) data.mobile2 = input.phone;
    }
    const ek = emailKey(input.email);
    if (ek && !customer.emailKeys.includes(ek)) {
      if (!customer.email1) data.email1 = input.email;
      else if (!customer.email2) data.email2 = input.email;
    }
    if (!customer.lastName && input.lastName) data.lastName = input.lastName;
    if (!customer.city && input.city) data.city = input.city;
    if (input.consentEmail) data.consentEmail = true;
    if (input.consentSms) data.consentSms = true;
    if (input.consentWhatsapp) data.consentWhatsapp = true;
    if (Object.keys(data).length) {
      const merged = { ...customer, ...data } as typeof customer;
      customer = await db.customer.update({ where: { id: customer.id }, data: { ...data, ...customerKeys(merged) } });
    }
  }

  const trip = input.tripId ? await db.trip.findUnique({ where: { id: input.tripId } }) : null;

  // Reuse an open, active inquiry (< N days, not closed / registered); otherwise open a new one
  let inquiry = await db.inquiry.findFirst({
    where: {
      customerId: customer.id,
      closedAt: null,
      createdAt: { gte: addDays(new Date(), -s.inquiryActiveDays) },
      NOT: { status: { startsWith: "REG_" } },
    },
    orderBy: { createdAt: "desc" },
  });
  const isNewInquiry = !inquiry;
  if (!inquiry) {
    inquiry = await db.inquiry.create({
      data: {
        customerId: customer.id,
        ownerId: input.ownerId ?? customer.ownerId,
        source: input.source,
        sourceDetail: input.sourceDetail ?? null,
        message: input.message ?? null,
        destinations: input.destinations ?? (trip ? [trip.destination] : []),
        howHeard: input.howHeard ?? [],
        trips: trip ? { connect: { id: trip.id } } : undefined,
      },
    });
  } else {
    inquiry = await db.inquiry.update({
      where: { id: inquiry.id },
      data: {
        trips: trip ? { connect: { id: trip.id } } : undefined,
        destinations: [...new Set([...inquiry.destinations, ...(input.destinations ?? []), ...(trip ? [trip.destination] : [])])],
      },
    });
  }

  await logInteraction({
    customerId: customer.id,
    inquiryId: inquiry.id,
    type: "FORM",
    direction: "IN",
    body: [
      isNewInquiry ? "פניה חדשה" : "פניה חוזרת / עדכון פרטים",
      trip ? `טיול: ${trip.internalName}` : null,
      input.sourceDetail,
      input.message,
    ]
      .filter(Boolean)
      .join(" · "),
    meta: { source: input.source },
    important: isNewInquiry,
    automatic: !input.authorId,
    authorId: input.authorId,
  });

  if (trip) {
    const l = AUTO_LISTS.tripInterest(trip.id, trip.internalName);
    await addToAutoList(l.key, l.name, customer.id);
  }

  if (input.sendTripDetails && !input.silent && trip?.detailsMessage && s.tripDetailsMessage.enabled && !customer.blocked) {
    const channel = s.tripDetailsMessage.channel;
    const reachable = channel === "EMAIL" ? customer.emailKeys.length > 0 : customer.phoneKeys.length > 0;
    const purpose = `trip-details:${trip.id}`;
    const sentToday = await db.outboundMessage.findFirst({
      where: { customerId: customer.id, purpose, createdAt: { gte: addDays(new Date(), -1) } },
      select: { id: true },
    });
    if (reachable && !sentToday) {
      const tripName = trip.publicName ?? trip.internalName;
      const vars = await templateVars(customer, { טיול: tripName, קישור_טיול: trip.url });
      await scheduleMessage({
        customerId: customer.id,
        channel,
        subject: channel === "EMAIL" ? `פרטי הטיול: ${tripName}` : null,
        body: renderTemplate(trip.detailsMessage, vars),
        purpose,
      });
    }
  }

  if (isNewInquiry) {
    await addToAutoList(AUTO_LISTS.newLeads.key, AUTO_LISTS.newLeads.name, customer.id);
    if (!input.deferFollowUp) {
      await createTask({
        customerId: customer.id,
        inquiryId: inquiry.id,
        assigneeId: inquiry.ownerId,
        dueAt: nextWorkingTime(addMinutes(new Date(), 5), s),
        note: "ליד חדש - שיחת מיון",
        automatic: true,
      });
      await notify({
        userId: inquiry.ownerId,
        type: "NEW_LEAD",
        title: `ליד חדש: ${customerName(customer)}`,
        body: [labelOf(LEAD_SOURCES, input.source), trip?.internalName, input.sourceDetail, input.message].filter(Boolean).join(" · "),
        link: `/customers/${customer.id}`,
        customerId: customer.id,
        actorId: input.authorId,
      });
    }

    if (!input.silent && customer.mobile1 && !customer.blocked) {
      const vars = await templateVars(customer, { טיול: trip?.publicName ?? trip?.internalName });
      if (s.welcomeMessage.enabled) {
        await scheduleMessage({
          customerId: customer.id,
          channel: s.welcomeMessage.channel,
          body: renderTemplate(s.welcomeMessage.body, vars),
          purpose: "welcome",
        });
      }
      // Customer journey: if the questionnaire wasn't filled, a bot asks again the next day at 17:00
      if (s.questionnaireReminder.enabled && !customer.questionnaireAt) {
        await scheduleMessage({
          customerId: customer.id,
          channel: s.questionnaireReminder.channel,
          body: renderTemplate(s.questionnaireReminder.body, vars),
          scheduledAt: nextDayAtHour(new Date(), s.questionnaireReminder.hour, s),
          purpose: "questionnaire-reminder",
        });
      }
    }
  }

  return { customer, inquiry, isNewCustomer, isNewInquiry };
}
