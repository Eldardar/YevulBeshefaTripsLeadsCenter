import Link from "next/link";
import type { Customer, Task, User } from "@prisma/client";
import { formatDateTime, relativeTime, toLocalInput } from "@/lib/time";
import { formatPhone, telLink, whatsappLink } from "@/lib/phone";
import { ActionButton, ModalForm } from "./client";
import { Badge, cx } from "./ui";
import { cancelTask, completeTask, rescheduleTask, snoozeTask } from "@/app/actions/tasks";

type T = Task & { customer?: Customer; assignee?: User | null };

export function TaskRow({ task, reps, showCustomer = true, showAssignee }: { task: T; reps: { id: string; name: string }[]; showCustomer?: boolean; showAssignee?: boolean }) {
  const now = new Date();
  const overdue = task.status === "OPEN" && task.dueAt < now;
  const c = task.customer;
  return (
    <div className={cx("flex flex-wrap items-start gap-3 rounded-lg border p-3", overdue ? "border-red-200 bg-red-50/40" : "border-zinc-200 bg-white")}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {showCustomer && c && (
            <Link href={`/customers/${c.id}`} className="font-semibold link">
              {c.firstName} {c.lastName}
            </Link>
          )}
          <span className={cx("text-xs", overdue ? "font-semibold text-red-600" : "text-zinc-500")}>
            {formatDateTime(task.dueAt)} · {relativeTime(task.dueAt, now)}
          </span>
          {task.automatic && <Badge color="violet">אוטומטית</Badge>}
          {showAssignee && task.assignee && <Badge>{task.assignee.name}</Badge>}
        </div>
        <div className="mt-0.5 text-sm text-zinc-700">{task.note}</div>
        {showCustomer && c?.mobile1 && (
          <div className="mt-1 flex gap-3 text-xs">
            <a href={telLink(c.mobile1) ?? "#"} className="link" dir="ltr">{formatPhone(c.mobile1)}</a>
            <a href={whatsappLink(c.mobile1) ?? "#"} target="_blank" rel="noreferrer" className="text-emerald-700 hover:underline">ווצאפ</a>
          </div>
        )}
      </div>
      {task.status === "OPEN" && (
        <div className="flex flex-wrap items-center gap-1">
          <ActionButton action={completeTask} fields={{ id: task.id }} className="btn-primary btn-sm">✓ בוצע</ActionButton>
          <ActionButton action={snoozeTask} fields={{ id: task.id, minutes: "60" }}>+שעה</ActionButton>
          <ActionButton action={snoozeTask} fields={{ id: task.id, minutes: "" }}>מחר</ActionButton>
          <ModalForm trigger="עריכה" triggerClass="btn-secondary btn-sm" title="עריכת / דחיית תזכורת" action={rescheduleTask}>
            <input type="hidden" name="id" value={task.id} />
            <div>
              <label className="label">מועד</label>
              <input type="datetime-local" name="dueAt" defaultValue={toLocalInput(task.dueAt)} className="input" required />
            </div>
            <div>
              <label className="label">נציג מטפל</label>
              <select name="assigneeId" defaultValue={task.assigneeId ?? ""} className="input">
                {reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">הערה</label>
              <textarea name="note" defaultValue={task.note} className="input" />
            </div>
          </ModalForm>
          <ActionButton action={cancelTask} fields={{ id: task.id }} className="btn-ghost btn-sm text-zinc-400" confirm="לבטל את התזכורת?">×</ActionButton>
        </div>
      )}
      {task.status !== "OPEN" && <Badge>{task.status === "DONE" ? "בוצע" : "בוטל"}</Badge>}
    </div>
  );
}
