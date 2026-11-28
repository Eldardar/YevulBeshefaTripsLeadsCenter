"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { bool, fail, int, ok, str, strs, type ActionState } from "@/lib/action";
import { addToList, removeFromList } from "@/lib/services/lists";
import { enrollInSequence } from "@/lib/services/sequences";
import { findCustomerByContact } from "@/lib/services/leads";

// ── Lists ──
export async function createList(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const name = str(fd, "name");
  if (!name) return fail("יש להזין שם");
  const list = await db.list.create({ data: { name, description: str(fd, "description") } });
  revalidatePath("/lists");
  redirect(`/lists/${list.id}`);
}

export async function updateList(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  await db.list.update({ where: { id: str(fd, "id")! }, data: { name: str(fd, "name") ?? "", description: str(fd, "description") } });
  revalidatePath("/lists");
  return ok();
}

export async function deleteList(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const list = await db.list.findUniqueOrThrow({ where: { id: str(fd, "id")! } });
  if (list.autoKey) return fail("לא ניתן למחוק רשימה אוטומטית");
  await db.list.delete({ where: { id: list.id } });
  revalidatePath("/lists");
  redirect("/lists");
}

export async function addMemberToList(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const listId = str(fd, "listId")!;
  const target = str(fd, "target");
  if (!target) return fail("יש להזין מספר לקוח, טלפון או מייל");
  const num = /^\d{1,7}$/.test(target) ? parseInt(target, 10) : null;
  const c = num ? await db.customer.findUnique({ where: { number: num } }) : await findCustomerByContact(target, target);
  if (!c) return fail("לא נמצא לקוח");
  await addToList(listId, c.id, user.id);
  revalidatePath(`/lists/${listId}`);
  return ok(`${c.firstName} ${c.lastName} נוסף/ה`);
}

export async function removeMember(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const listId = str(fd, "listId")!;
  await removeFromList(listId, str(fd, "customerId")!, user.id);
  revalidatePath(`/lists/${listId}`);
  return ok();
}

// ── Library folders & templates ──
export async function saveFolder(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const kind = str(fd, "kind");
  const id = str(fd, "id");
  const name = str(fd, "name");
  if (!name) return fail("יש להזין שם תיקיה");
  const data = { name, parentId: str(fd, "parentId") };
  if (kind === "notes") {
    if (id) await db.noteFolder.update({ where: { id }, data: { name } });
    else await db.noteFolder.create({ data });
  } else {
    if (id) await db.messageFolder.update({ where: { id }, data: { name } });
    else await db.messageFolder.create({ data });
  }
  revalidatePath("/library");
  return ok();
}

export async function deleteFolder(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const id = str(fd, "id")!;
  if (str(fd, "kind") === "notes") await db.noteFolder.delete({ where: { id } });
  else await db.messageFolder.delete({ where: { id } });
  revalidatePath("/library");
  return ok();
}

export async function saveMessageTemplate(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const id = str(fd, "id");
  const data = {
    folderId: str(fd, "folderId")!,
    title: str(fd, "title") ?? "",
    kind: str(fd, "kind") ?? "SHORT",
    channels: strs(fd, "channels"),
    subject: str(fd, "subject"),
    body: str(fd, "body") ?? "",
    mediaUrl: str(fd, "mediaUrl"),
  };
  if (!data.title || !data.body) return fail("יש למלא כותרת ותוכן");
  if (data.channels.length === 0) return fail("יש לבחור לפחות ערוץ אחד");
  if (id) await db.messageTemplate.update({ where: { id }, data });
  else await db.messageTemplate.create({ data });
  revalidatePath("/library");
  return ok("נשמר");
}

export async function saveNoteTemplate(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const id = str(fd, "id");
  const data = { folderId: str(fd, "folderId")!, title: str(fd, "title") ?? "", body: str(fd, "body") ?? "" };
  if (!data.title || !data.body) return fail("יש למלא כותרת ותוכן");
  if (id) await db.noteTemplate.update({ where: { id }, data });
  else await db.noteTemplate.create({ data });
  revalidatePath("/library");
  return ok("נשמר");
}

export async function deleteTemplate(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const id = str(fd, "id")!;
  if (str(fd, "kind") === "notes") await db.noteTemplate.delete({ where: { id } });
  else await db.messageTemplate.delete({ where: { id } });
  revalidatePath("/library");
  return ok();
}

// ── Sequences ──
export async function saveSequence(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const id = str(fd, "id");
  const data = {
    name: str(fd, "name") ?? "",
    description: str(fd, "description"),
    triggerListId: str(fd, "triggerListId"),
    active: str(fd, "active") !== "no",
    stopOnListExit: bool(fd, "stopOnListExit"),
  };
  if (!data.name) return fail("יש להזין שם");
  if (id) {
    await db.sequence.update({ where: { id }, data });
    revalidatePath(`/sequences/${id}`);
    revalidatePath("/sequences");
    return ok("נשמר");
  }
  const seq = await db.sequence.create({ data });
  revalidatePath("/sequences");
  redirect(`/sequences/${seq.id}`);
}

export async function saveStep(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const sequenceId = str(fd, "sequenceId")!;
  const id = str(fd, "id");
  const days = int(fd, "delayDays") ?? 0;
  const hours = int(fd, "delayHours") ?? 0;
  const minutes = int(fd, "delayMinutes") ?? 0;
  const hourStr = str(fd, "sendHour");
  const data = {
    delayMinutes: days * 1440 + hours * 60 + minutes,
    sendHour: hourStr == null ? null : Math.min(23, Math.max(0, parseInt(hourStr, 10))),
    channel: str(fd, "channel") ?? "WHATSAPP",
    templateId: str(fd, "templateId"),
    subject: str(fd, "subject"),
    body: str(fd, "body") ?? "",
  };
  if (!data.templateId && !data.body) return fail("יש לבחור מסר מהספריה או לכתוב תוכן");
  if (id) await db.sequenceStep.update({ where: { id }, data });
  else {
    const count = await db.sequenceStep.count({ where: { sequenceId } });
    await db.sequenceStep.create({ data: { ...data, sequenceId, position: count } });
  }
  revalidatePath(`/sequences/${sequenceId}`);
  return ok("השלב נשמר");
}

export async function deleteStep(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const step = await db.sequenceStep.delete({ where: { id: str(fd, "id")! } });
  const rest = await db.sequenceStep.findMany({ where: { sequenceId: step.sequenceId }, orderBy: { position: "asc" } });
  for (const [i, s] of rest.entries()) if (s.position !== i) await db.sequenceStep.update({ where: { id: s.id }, data: { position: i } });
  revalidatePath(`/sequences/${step.sequenceId}`);
  return ok();
}

export async function moveStep(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const id = str(fd, "id")!;
  const dir = int(fd, "dir") ?? 1;
  const step = await db.sequenceStep.findUniqueOrThrow({ where: { id } });
  const other = await db.sequenceStep.findFirst({ where: { sequenceId: step.sequenceId, position: step.position + dir } });
  if (other) {
    await db.sequenceStep.update({ where: { id: other.id }, data: { position: step.position } });
    await db.sequenceStep.update({ where: { id }, data: { position: other.position } });
  }
  revalidatePath(`/sequences/${step.sequenceId}`);
  return ok();
}

export async function enrollListMembers(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const sequenceId = str(fd, "sequenceId")!;
  const listId = str(fd, "listId");
  if (!listId) return fail("יש לבחור רשימה");
  const members = await db.listMember.findMany({ where: { listId } });
  let n = 0;
  for (const m of members) if (await enrollInSequence(sequenceId, m.customerId)) n++;
  revalidatePath(`/sequences/${sequenceId}`);
  return ok(`${n} לקוחות נרשמו לסדרה`);
}

export async function stopEnrollment(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const e = await db.sequenceEnrollment.update({ where: { id: str(fd, "id")! }, data: { status: "STOPPED" } });
  revalidatePath(`/sequences/${e.sequenceId}`);
  return ok();
}
