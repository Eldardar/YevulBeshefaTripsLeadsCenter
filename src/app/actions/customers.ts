"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { bool, fail, int, ok, str, strs, type ActionState } from "@/lib/action";
import { customerKeys } from "@/lib/phone";
import { genderKey, passportKey } from "@/lib/travelers";
import { ageGroupFromBirthYear } from "@/lib/age";
import { parseLocalInput, israelParts } from "@/lib/time";
import { stageOf, statusLabel } from "@/lib/constants";
import { intakeLead, findCustomerByContact } from "@/lib/services/leads";
import { logInteraction } from "@/lib/services/timeline";
import { setInquiryStatus, logCall } from "@/lib/services/status";
import { createTask } from "@/lib/services/tasks";
import { customerName, notify } from "@/lib/services/notifications";
import { scheduleMessage, renderForCustomer } from "@/lib/services/outbound";
import { listTemplates, renderWaTemplate } from "@/lib/messaging/whatsapp";
import { addToList, removeFromList } from "@/lib/services/lists";
import { customerWhere, parseFilters } from "@/lib/queries/customers";

const rv = (customerId?: string) => {
  if (customerId) revalidatePath(`/customers/${customerId}`);
  revalidatePath("/customers");
  revalidatePath("/");
};

export async function createCustomer(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const firstName = str(fd, "firstName");
  const phone = str(fd, "phone");
  const email = str(fd, "email");
  if (!firstName) return fail("יש להזין שם פרטי");
  if (!phone && !email) return fail("יש להזין טלפון או מייל");
  const existing = await findCustomerByContact(phone, email);
  const ownerSel = str(fd, "ownerId");
  const { customer } = await intakeLead({
    firstName,
    lastName: str(fd, "lastName") ?? "",
    phone,
    email,
    city: str(fd, "city"),
    source: str(fd, "source") ?? "MANUAL",
    sourceDetail: str(fd, "sourceDetail"),
    message: str(fd, "message"),
    tripId: str(fd, "tripId"),
    consentEmail: bool(fd, "consentEmail"),
    consentSms: bool(fd, "consentSms"),
    consentWhatsapp: bool(fd, "consentWhatsapp"),
    silent: !bool(fd, "sendWelcome"),
    ownerId: ownerSel === "auto" ? null : ownerSel ?? user.id,
    authorId: user.id,
  });
  rv();
  redirect(`/customers/${customer.id}${existing ? "?merged=1" : ""}`);
}

export async function updateContact(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = str(fd, "id")!;
  const data = {
    firstName: str(fd, "firstName") ?? "",
    lastName: str(fd, "lastName") ?? "",
    mobile1: str(fd, "mobile1"),
    mobile2: str(fd, "mobile2"),
    landline: str(fd, "landline"),
    email1: str(fd, "email1"),
    email2: str(fd, "email2"),
    address: str(fd, "address"),
    city: str(fd, "city"),
    zip: str(fd, "zip"),
    birthDate: str(fd, "birthDate") ? parseLocalInput(str(fd, "birthDate")) : null,
  };
  if (!data.firstName) return fail("שם פרטי הוא שדה חובה");
  const current = await db.customer.findUniqueOrThrow({ where: { id } });
  let birthYear = current.birthYear;
  if (data.birthDate) birthYear = israelParts(data.birthDate).year;
  await db.customer.update({
    where: { id },
    data: {
      ...data,
      ...customerKeys(data),
      birthYear,
      ageGroup: current.ageGroupManual ? current.ageGroup : ageGroupFromBirthYear(birthYear),
    },
  });
  await logInteraction({ customerId: id, type: "SYSTEM", body: "פרטי הקשר עודכנו", authorId: user.id });
  rv(id);
  return ok("נשמר");
}

export async function updateProfile(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = str(fd, "id")!;
  const birthYear = int(fd, "birthYear");
  const ageGroupSel = str(fd, "ageGroup") ?? "AUTO";
  const manual = ageGroupSel !== "AUTO";
  const observant = str(fd, "observant");
  await db.customer.update({
    where: { id },
    data: {
      sorted: str(fd, "sorted") === "yes",
      recentTrails: str(fd, "recentTrails"),
      aerobicSport: str(fd, "aerobicSport"),
      hometown: str(fd, "hometown"),
      birthYear,
      ageGroup: manual ? ageGroupSel : ageGroupFromBirthYear(birthYear),
      ageGroupManual: manual,
      organizedTripBefore: str(fd, "organizedTripBefore"),
      tripTypes: strs(fd, "tripTypes"),
      accommodation: strs(fd, "accommodation"),
      effortLevels: strs(fd, "effortLevels"),
      animalRiding: strs(fd, "animalRiding"),
      seaActivities: strs(fd, "seaActivities"),
      observant: observant === "yes" ? true : observant === "no" ? false : null,
      occupation: str(fd, "occupation"),
    },
  });
  await logInteraction({ customerId: id, type: "SYSTEM", body: "אפיון הלקוח עודכן", authorId: user.id });
  rv(id);
  return ok("האפיון נשמר");
}

export async function updateTravelerDetails(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = str(fd, "id")!;
  const date = (k: string) => (str(fd, k) ? parseLocalInput(str(fd, k)) : null);
  const passportNumber = str(fd, "passportNumber");
  if (passportNumber && !passportKey(passportNumber)) return fail("מספר הדרכון אינו תקין");
  await db.customer.update({
    where: { id },
    data: {
      firstNameEn: str(fd, "firstNameEn")?.toUpperCase() ?? null,
      lastNameEn: str(fd, "lastNameEn")?.toUpperCase() ?? null,
      gender: genderKey(str(fd, "gender")),
      citizenship: str(fd, "citizenship"),
      passportNumber,
      passportKey: passportKey(passportNumber),
      passportIssued: date("passportIssued"),
      passportExpires: date("passportExpires"),
      passportIssuePlace: str(fd, "passportIssuePlace"),
      foodPreference: str(fd, "foodPreference"),
      medicalNotes: str(fd, "medicalNotes"),
      emergencyName: str(fd, "emergencyName"),
      emergencyPhone: str(fd, "emergencyPhone"),
    },
  });
  await logInteraction({ customerId: id, type: "SYSTEM", body: "פרטי הנוסע והדרכון עודכנו", authorId: user.id });
  rv(id);
  return ok("נשמר");
}

export async function updateConsent(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = str(fd, "id")!;
  const before = await db.customer.findUniqueOrThrow({ where: { id } });
  const data = {
    consentEmail: bool(fd, "consentEmail"),
    consentSms: bool(fd, "consentSms"),
    consentWhatsapp: bool(fd, "consentWhatsapp"),
    blocked: bool(fd, "blocked"),
  };
  await db.customer.update({ where: { id }, data });
  const names = { consentEmail: "דיוור במייל", consentSms: "דיוור ב-SMS", consentWhatsapp: "דיוור בווצאפ", blocked: "חסום" } as const;
  const changes = (Object.keys(data) as (keyof typeof data)[])
    .filter((k) => before[k] !== data[k])
    .map((k) => `${names[k]}: ${data[k] ? "כן" : "לא"}`);
  if (changes.length) await logInteraction({ customerId: id, type: "LIST", body: `עדכון הרשאות דיוור – ${changes.join(", ")}`, authorId: user.id });
  rv(id);
  return ok("נשמר");
}

export async function updateInquiryFields(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = str(fd, "inquiryId")!;
  const inq = await db.inquiry.update({
    where: { id },
    data: {
      howHeard: strs(fd, "howHeard"),
      priceOk: str(fd, "priceOk"),
      targetTime: str(fd, "targetTime"),
      moreInterested: str(fd, "moreInterested"),
      kidsCount: str(fd, "kidsCount"),
      kidsAges: str(fd, "kidsAges"),
      familyAudience: strs(fd, "familyAudience"),
      beenToDestination: str(fd, "beenToDestination"),
      destinations: strs(fd, "destinations"),
      suitableMonths: str(fd, "suitableMonths"),
      holidays: str(fd, "holidays"),
      specificDates: str(fd, "specificDates"),
      trips: { set: strs(fd, "tripIds").map((tid) => ({ id: tid })) },
    },
  });
  await logInteraction({ customerId: inq.customerId, inquiryId: id, type: "SYSTEM", body: "פרטי הפניה עודכנו", authorId: user.id });
  rv(inq.customerId);
  return ok("נשמר");
}

export async function changeStatus(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = str(fd, "inquiryId")!;
  const status = str(fd, "status")!;
  const inq = await setInquiryStatus(id, status, { authorId: user.id });
  rv(inq.customerId);
  revalidatePath("/pipeline");
  return ok(`הסטטוס עודכן ל: ${statusLabel(status)}`);
}

export async function moveToStage(_: ActionState, fd: FormData): Promise<ActionState> {
  // Kanban drop: if the status already belongs to the stage keep it, else pick the stage's first status
  const user = await requireUser();
  const id = str(fd, "inquiryId")!;
  const status = str(fd, "status")!;
  const inq = await db.inquiry.findUniqueOrThrow({ where: { id } });
  if (stageOf(inq.status) === stageOf(status)) return ok();
  await setInquiryStatus(id, status, { authorId: user.id });
  revalidatePath("/pipeline");
  return ok();
}

export async function reassign(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const customerId = str(fd, "customerId")!;
  const ownerId = str(fd, "ownerId");
  const owner = ownerId ? await db.user.findUnique({ where: { id: ownerId } }) : null;
  const before = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
  const c = await db.customer.update({ where: { id: customerId }, data: { ownerId } });
  await db.inquiry.updateMany({ where: { customerId, closedAt: null }, data: { ownerId } });
  await db.task.updateMany({ where: { customerId, status: "OPEN" }, data: { assigneeId: ownerId } });
  await logInteraction({ customerId, type: "SYSTEM", body: `הלקוח הועבר לטיפול: ${owner?.name ?? "ללא נציג"}`, authorId: user.id });
  if (ownerId && ownerId !== before.ownerId) {
    await notify({
      userId: ownerId,
      type: "CUSTOMER_ASSIGNED",
      title: `${user.name} העביר/ה אליך לקוח: ${customerName(c)}`,
      link: `/customers/${customerId}`,
      customerId,
      actorId: user.id,
    });
  }
  rv(customerId);
  return ok("הנציג עודכן");
}

export async function addNote(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const customerId = str(fd, "customerId")!;
  const body = str(fd, "body");
  if (!body) return fail("יש לכתוב הערה");
  await logInteraction({
    customerId,
    inquiryId: str(fd, "inquiryId"),
    type: "NOTE",
    body,
    important: bool(fd, "important"),
    authorId: user.id,
  });
  // Optional follow-up reminder in the same form
  const due = parseLocalInput(str(fd, "followupAt"));
  if (due) {
    await createTask({
      customerId,
      inquiryId: str(fd, "inquiryId"),
      assigneeId: str(fd, "assigneeId") ?? user.id,
      createdById: user.id,
      dueAt: due,
      note: str(fd, "followupNote") ?? body.slice(0, 200),
    });
  }
  rv(customerId);
  return ok("ההערה נשמרה");
}

export async function toggleImportant(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const id = str(fd, "id")!;
  const it = await db.interaction.findUniqueOrThrow({ where: { id } });
  await db.interaction.update({ where: { id }, data: { important: !it.important } });
  rv(it.customerId);
  return ok();
}

export async function logCallAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const inquiryId = str(fd, "inquiryId");
  const outcome = str(fd, "outcome");
  if (!inquiryId) return fail("אין פניה פתוחה ללקוח – יש לפתוח פניה חדשה");
  if (!outcome) return fail("יש לבחור תוצאת שיחה");
  const finalStatus = await logCall({
    inquiryId,
    outcome,
    note: str(fd, "note") ?? "",
    authorId: user.id,
    direction: (str(fd, "direction") as "IN" | "OUT") ?? "OUT",
  });
  const inq = await db.inquiry.findUniqueOrThrow({ where: { id: inquiryId } });
  rv(inq.customerId);
  revalidatePath("/tasks");
  return ok(`השיחה נרשמה · סטטוס: ${statusLabel(finalStatus)}`);
}

export async function createTaskAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const customerId = str(fd, "customerId")!;
  const dueAt = parseLocalInput(str(fd, "dueAt"));
  if (!dueAt) return fail("יש לבחור תאריך ושעה");
  const note = [str(fd, "templateNote"), str(fd, "note")].filter(Boolean).join(" – ");
  if (!note) return fail("יש לכתוב או לבחור הערה");
  await createTask({
    customerId,
    inquiryId: str(fd, "inquiryId"),
    assigneeId: str(fd, "assigneeId") ?? user.id,
    createdById: user.id,
    dueAt,
    note,
  });
  rv(customerId);
  revalidatePath("/tasks");
  return ok("התזכורת נוצרה");
}

export async function sendMessageAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const customerId = str(fd, "customerId")!;
  const channel = str(fd, "channel") ?? "WHATSAPP";
  const raw = str(fd, "body");
  if (!raw) return fail("ההודעה ריקה");
  const when = str(fd, "when") === "later" ? parseLocalInput(str(fd, "scheduledAt")) : null;
  if (str(fd, "when") === "later" && (!when || when < new Date())) return fail("יש לבחור מועד עתידי לשליחה");
  const body = await renderForCustomer(customerId, raw, user);
  const subject = str(fd, "subject") ? await renderForCustomer(customerId, str(fd, "subject")!, user) : null;
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
  if (c.blocked) return fail("הלקוח מסומן כחסום – לא ניתן לשלוח");
  if (channel === "EMAIL" && !c.email1 && !c.email2) return fail("ללקוח אין כתובת מייל");
  if (channel !== "EMAIL" && c.phoneKeys.length === 0) return fail("ללקוח אין מספר טלפון");
  const msg = await scheduleMessage({
    customerId,
    channel,
    body,
    subject,
    mediaUrl: str(fd, "mediaUrl"),
    scheduledAt: when ?? new Date(),
    templateId: str(fd, "templateId"),
    createdById: user.id,
  });
  rv(customerId);
  if (when) return ok("ההודעה תוזמנה");
  const after = await db.outboundMessage.findUnique({ where: { id: msg.id }, select: { status: true, error: true } });
  return after?.status === "FAILED" ? fail(after.error ?? "השליחה נכשלה") : ok("ההודעה נשלחה");
}

export async function sendWhatsappTemplateAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const customerId = str(fd, "customerId")!;
  const name = str(fd, "name");
  const language = str(fd, "language");
  if (!name || !language) return fail("יש לבחור תבנית");
  const list = await listTemplates();
  if (!list.ok) return fail(list.error);
  const tpl = list.templates.find((t) => t.name === name && t.language === language && t.supported);
  if (!tpl) return fail("התבנית לא נמצאה או אינה מאושרת");
  const params = fd.getAll("params").map((v) => String(v).trim());
  if (params.length !== tpl.paramCount || params.some((p) => !p)) return fail("יש למלא את כל המשתנים בתבנית");
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
  if (c.blocked) return fail("הלקוח מסומן כחסום – לא ניתן לשלוח");
  if (c.phoneKeys.length === 0) return fail("ללקוח אין מספר טלפון");
  const msg = await scheduleMessage({
    customerId,
    channel: "WHATSAPP",
    body: renderWaTemplate(tpl.body, params),
    createdById: user.id,
    purpose: "wa-template",
    waTemplate: { name, language, params },
  });
  rv(customerId);
  const after = await db.outboundMessage.findUnique({ where: { id: msg.id }, select: { status: true, error: true } });
  return after?.status === "FAILED" ? fail(after.error ?? "השליחה נכשלה") : ok("התבנית נשלחה");
}

export async function cancelOutbound(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const id = str(fd, "id")!;
  const m = await db.outboundMessage.update({ where: { id }, data: { status: "CANCELED" } });
  rv(m.customerId);
  return ok();
}

export async function logInbound(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const customerId = str(fd, "customerId")!;
  const body = str(fd, "body");
  if (!body) return fail("ההודעה ריקה");
  await logInteraction({ customerId, type: str(fd, "channel") ?? "WHATSAPP", direction: "IN", body, subject: str(fd, "subject"), meta: { loggedBy: user.id } });
  rv(customerId);
  return ok();
}

export async function openInquiry(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const customerId = str(fd, "customerId")!;
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
  const tripId = str(fd, "tripId");
  const inq = await db.inquiry.create({
    data: {
      customerId,
      ownerId: c.ownerId ?? user.id,
      source: str(fd, "source") ?? "MANUAL",
      message: str(fd, "message"),
      trips: tripId ? { connect: { id: tripId } } : undefined,
    },
  });
  await logInteraction({ customerId, inquiryId: inq.id, type: "FORM", body: "נפתחה פניה חדשה ידנית", important: true, authorId: user.id });
  rv(customerId);
  return ok("נפתחה פניה חדשה");
}

export async function linkCustomer(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const fromId = str(fd, "customerId")!;
  const target = str(fd, "target");
  if (!target) return fail("יש להזין מספר לקוח או טלפון");
  const num = /^\d{1,7}$/.test(target) ? parseInt(target, 10) : null;
  const other = num ? await db.customer.findUnique({ where: { number: num } }) : await findCustomerByContact(target, target);
  if (!other) return fail("לא נמצא לקוח תואם");
  if (other.id === fromId) return fail("לא ניתן לקשר לקוח לעצמו");
  await db.customerLink.upsert({
    where: { fromId_toId: { fromId, toId: other.id } },
    create: { fromId, toId: other.id, relation: str(fd, "relation") ?? "" },
    update: { relation: str(fd, "relation") ?? "" },
  });
  await logInteraction({ customerId: fromId, type: "SYSTEM", body: `קושר ללקוח ${other.firstName} ${other.lastName} (#${other.number})`, authorId: user.id });
  rv(fromId);
  revalidatePath(`/customers/${other.id}`);
  return ok("הלקוחות קושרו");
}

export async function unlinkCustomer(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const id = str(fd, "linkId")!;
  const l = await db.customerLink.delete({ where: { id } });
  rv(l.fromId);
  revalidatePath(`/customers/${l.toId}`);
  return ok();
}

export async function addCustomerToList(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const customerId = str(fd, "customerId")!;
  const listId = str(fd, "listId");
  if (!listId) return fail("יש לבחור רשימה");
  await addToList(listId, customerId, user.id);
  rv(customerId);
  return ok();
}

export async function removeCustomerFromList(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const customerId = str(fd, "customerId")!;
  await removeFromList(str(fd, "listId")!, customerId, user.id);
  rv(customerId);
  revalidatePath("/lists");
  return ok();
}

export async function addFilteredToList(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const listId = str(fd, "listId");
  if (!listId) return fail("יש לבחור רשימה");
  const filters = parseFilters(Object.fromEntries(new URLSearchParams(str(fd, "query") ?? "")));
  const ids = await db.customer.findMany({ where: customerWhere(filters, user.id), select: { id: true }, take: 5000 });
  for (const c of ids) await addToList(listId, c.id, user.id);
  revalidatePath("/lists");
  return ok(`${ids.length} לקוחות נוספו לרשימה`);
}

export async function deleteCustomer(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = str(fd, "id")!;
  const orders = await db.order.count({ where: { customerId: id, status: { not: "CANCELED" } } });
  if (orders) return fail("ללקוח יש הזמנות פעילות – לא ניתן למחוק");
  await db.customer.delete({ where: { id } });
  revalidatePath("/customers");
  redirect("/customers");
}
