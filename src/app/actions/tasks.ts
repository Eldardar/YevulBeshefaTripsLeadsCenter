"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fail, ok, str, int, type ActionState } from "@/lib/action";
import { addMinutes, parseLocalInput, formatDateTime } from "@/lib/time";
import { getSettings } from "@/lib/settings";
import { nextWorkingTime } from "@/lib/workhours";
import { logInteraction } from "@/lib/services/timeline";
import { customerName, notify } from "@/lib/services/notifications";

const rv = (customerId: string) => {
  revalidatePath("/");
  revalidatePath("/tasks");
  revalidatePath(`/customers/${customerId}`);
};

export async function completeTask(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const t = await db.task.update({ where: { id: str(fd, "id")! }, data: { status: "DONE", doneAt: new Date() } });
  await logInteraction({ customerId: t.customerId, inquiryId: t.inquiryId, type: "TASK", body: `תזכורת בוצעה: ${t.note}`, authorId: user.id });
  rv(t.customerId);
  return ok();
}

export async function cancelTask(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const t = await db.task.update({ where: { id: str(fd, "id")! }, data: { status: "CANCELED" } });
  await logInteraction({ customerId: t.customerId, inquiryId: t.inquiryId, type: "TASK", body: `תזכורת בוטלה: ${t.note}`, authorId: user.id });
  rv(t.customerId);
  return ok();
}

// Postpone by N minutes (snooze) or to "tomorrow morning"
export async function snoozeTask(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const id = str(fd, "id")!;
  const s = await getSettings();
  const minutes = int(fd, "minutes");
  const due = minutes ? nextWorkingTime(addMinutes(new Date(), minutes), s) : nextWorkingTime(addMinutes(new Date(), 60 * 14), s);
  const t = await db.task.update({ where: { id }, data: { dueAt: due, dueNotifiedAt: null } });
  rv(t.customerId);
  return ok(`נדחה ל-${formatDateTime(due)}`);
}

export async function rescheduleTask(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = str(fd, "id")!;
  const due = parseLocalInput(str(fd, "dueAt"));
  if (!due) return fail("יש לבחור מועד");
  const before = await db.task.findUniqueOrThrow({ where: { id } });
  const t = await db.task.update({
    where: { id },
    data: { dueAt: due, dueNotifiedAt: null, note: str(fd, "note") ?? before.note, assigneeId: str(fd, "assigneeId") ?? before.assigneeId },
    include: { assignee: true, customer: { select: { firstName: true, lastName: true } } },
  });
  if (t.assigneeId !== before.assigneeId) {
    await notify({
      userId: t.assigneeId,
      type: "TASK_ASSIGNED",
      title: `${user.name} העביר/ה אליך תזכורת: ${customerName(t.customer)}`,
      body: `${t.note} (${formatDateTime(due)})`,
      link: `/customers/${t.customerId}`,
      customerId: t.customerId,
      actorId: user.id,
    });
  }
  await logInteraction({ customerId: t.customerId, inquiryId: t.inquiryId, type: "TASK", body: `תזכורת עודכנה: ${formatDateTime(due)}${t.assignee ? ` · ${t.assignee.name}` : ""} – ${t.note}`, authorId: user.id });
  rv(t.customerId);
  return ok("התזכורת עודכנה");
}
