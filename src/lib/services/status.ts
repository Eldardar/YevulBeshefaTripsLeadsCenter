import { db } from "../db";
import { labelOf, CALL_OUTCOMES, stageOf, statusLabel } from "../constants";
import { logInteraction } from "./timeline";
import { createAutoFollowup, completeDueTasksForInquiry } from "./tasks";
import { cancelScheduledByPurpose } from "./outbound";

export async function setInquiryStatus(
  inquiryId: string,
  status: string,
  opts: { authorId?: string | null; automatic?: boolean; reason?: string } = {},
) {
  const inq = await db.inquiry.findUniqueOrThrow({ where: { id: inquiryId } });
  if (inq.status === status) return inq;
  const closed = stageOf(status) === "CLOSED";
  const updated = await db.inquiry.update({
    where: { id: inquiryId },
    data: { status, statusAt: new Date(), closedAt: closed ? new Date() : null },
  });
  await logInteraction({
    customerId: inq.customerId,
    inquiryId,
    type: "STATUS",
    body: `סטטוס פניה: ${statusLabel(inq.status)} ← ${statusLabel(status)}${opts.reason ? ` (${opts.reason})` : ""}`,
    meta: { from: inq.status, to: status },
    automatic: opts.automatic,
    authorId: opts.authorId,
  });
  if (closed) {
    await db.task.updateMany({ where: { inquiryId, status: "OPEN" }, data: { status: "CANCELED" } });
    await cancelScheduledByPurpose(inq.customerId, "questionnaire-reminder");
  }
  return updated;
}

// Next status after a call outcome, according to the pipeline in the spec.
// Returns null when the outcome should not change the status.
export function nextStatusForCall(current: string, outcome: string): string | null {
  const stage = stageOf(current);
  if (stage === "REGISTERED" || stage === "CLOSED") return null;
  // A lead that already passed the sorting call is in the follow-up phase
  const followup = stage === "PROCESS" || current === "NEW_SORTED" || current === "NEW_WHATSAPP_AFTER_3";
  const P = followup ? "PROC" : "NEW";

  const attempts = (kind: "UNAVAILABLE" | "NO_ANSWER") => {
    if (current === `${P}_${kind}_1`) return `${P}_${kind}_2`;
    if (current === `${P}_${kind}_2`) return `CLOSED_${kind}_3`;
    return `${P}_${kind}_1`;
  };

  switch (outcome) {
    case "UNAVAILABLE":
      return attempts("UNAVAILABLE");
    case "NO_ANSWER":
      return attempts("NO_ANSWER");
    case "BAD_PHONE":
      return "CLOSED_BAD_PHONE";
    case "ANSWERED_BUSY":
      return `${P}_ANSWERED_BUSY`;
    case "ANSWERED_NOT_INTERESTED":
      return "CLOSED_NOT_INTERESTED";
    case "ANSWERED_SORTED":
    case "ANSWERED_FIT":
      return followup ? null : "NEW_SORTED";
    case "ANSWERED_OBJECTIONS":
      return "PROC_OBJECTIONS";
    case "ANSWERED_PURCHASED":
      return "PROC_PURCHASED";
    default:
      return null;
  }
}

const NEEDS_RETRY = ["UNAVAILABLE", "NO_ANSWER", "ANSWERED_BUSY"];

export async function logCall(opts: {
  inquiryId: string;
  outcome: string;
  note?: string;
  authorId: string | null;
  direction?: "IN" | "OUT";
  durationSec?: number;
  recordingUrl?: string;
}) {
  const inq = await db.inquiry.findUniqueOrThrow({ where: { id: opts.inquiryId } });
  await logInteraction({
    customerId: inq.customerId,
    inquiryId: inq.id,
    type: "CALL",
    direction: opts.direction ?? "OUT",
    callOutcome: opts.outcome,
    body: opts.note ?? "",
    meta: { durationSec: opts.durationSec, recordingUrl: opts.recordingUrl },
    authorId: opts.authorId,
  });
  await completeDueTasksForInquiry(inq.id);
  if (["ANSWERED_SORTED", "ANSWERED_FIT"].includes(opts.outcome)) {
    await db.customer.update({ where: { id: inq.customerId }, data: { sorted: true } });
  }
  const next = nextStatusForCall(inq.status, opts.outcome);
  if (next) {
    await setInquiryStatus(inq.id, next, {
      authorId: opts.authorId,
      automatic: true,
      reason: `שיחה: ${labelOf(CALL_OUTCOMES, opts.outcome)}`,
    });
  }
  const finalStatus = next ?? inq.status;
  if (NEEDS_RETRY.includes(opts.outcome) && stageOf(finalStatus) !== "CLOSED") {
    await createAutoFollowup({
      customerId: inq.customerId,
      inquiryId: inq.id,
      assigneeId: inq.ownerId ?? opts.authorId,
      note: `ניסיון התקשרות נוסף (${labelOf(CALL_OUTCOMES, opts.outcome)})`,
    });
  }
  return finalStatus;
}
