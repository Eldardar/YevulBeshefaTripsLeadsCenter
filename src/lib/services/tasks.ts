import { db } from "../db";
import { getSettings } from "../settings";
import { addMinutes } from "../time";
import { nextWorkingTime } from "../workhours";
import { logInteraction } from "./timeline";
import { customerName, notify } from "./notifications";
import { formatDateTime } from "../time";

export async function createTask(input: {
  customerId: string;
  inquiryId?: string | null;
  assigneeId?: string | null;
  createdById?: string | null;
  dueAt: Date;
  note: string;
  automatic?: boolean;
}) {
  const task = await db.task.create({
    data: {
      customerId: input.customerId,
      inquiryId: input.inquiryId ?? null,
      assigneeId: input.assigneeId ?? null,
      createdById: input.createdById ?? null,
      dueAt: input.dueAt,
      note: input.note,
      automatic: input.automatic ?? false,
    },
    include: { assignee: true, customer: { select: { firstName: true, lastName: true } } },
  });
  if (!task.automatic && input.createdById) {
    await notify({
      userId: task.assigneeId,
      type: "TASK_ASSIGNED",
      title: `תזכורת חדשה עבורך: ${customerName(task.customer)}`,
      body: `${input.note} (${formatDateTime(input.dueAt)})`,
      link: `/customers/${input.customerId}`,
      customerId: input.customerId,
      actorId: input.createdById,
    });
  }
  await logInteraction({
    customerId: input.customerId,
    inquiryId: input.inquiryId,
    type: "TASK",
    body: `נוצרה תזכורת פולואפ${task.assignee ? ` ל${task.assignee.name}` : ""}: ${input.note}`,
    meta: { taskId: task.id, dueAt: input.dueAt.toISOString() },
    automatic: input.automatic,
    authorId: input.createdById,
  });
  return task;
}

// Auto follow-up after an unanswered / unavailable call: retry in X minutes (within working hours).
export async function createAutoFollowup(opts: {
  customerId: string;
  inquiryId: string;
  assigneeId: string | null;
  note: string;
  delayMinutes?: number;
}) {
  const s = await getSettings();
  const due = nextWorkingTime(addMinutes(new Date(), opts.delayMinutes ?? s.followupDelayMinutes), s);
  return createTask({
    customerId: opts.customerId,
    inquiryId: opts.inquiryId,
    assigneeId: opts.assigneeId,
    dueAt: due,
    note: opts.note,
    automatic: true,
  });
}

// A call was just made for this inquiry: close follow-ups that were due now.
export async function completeDueTasksForInquiry(inquiryId: string) {
  await db.task.updateMany({
    where: { inquiryId, status: "OPEN", dueAt: { lte: addMinutes(new Date(), 60) } },
    data: { status: "DONE", doneAt: new Date() },
  });
}
