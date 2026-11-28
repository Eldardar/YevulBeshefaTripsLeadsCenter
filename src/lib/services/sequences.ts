import { db } from "../db";
import { getSettings, type Settings } from "../settings";
import { addMinutes, israelParts, israelTime, addDays, israelDateKey } from "../time";
import { renderTemplate } from "../templates";
import { scheduleMessage, templateVars } from "./outbound";

function stepRunAt(base: Date, step: { delayMinutes: number; sendHour: number | null }, s: Settings): Date {
  let at = addMinutes(base, step.delayMinutes);
  if (step.sendHour != null) {
    const p = israelParts(at);
    let candidate = israelTime(p.year, p.month, p.day, step.sendHour, 0);
    if (candidate < at) candidate = addDays(candidate, 1);
    at = candidate;
  }
  // Never send on Shabbat or blocked dates (חגים)
  for (let i = 0; i < 14; i++) {
    const p = israelParts(at);
    const blocked = s.blockedDates.includes(israelDateKey(at));
    const shabbat = p.weekday === 6 || (p.weekday === 5 && p.hour >= 14);
    if (!blocked && !shabbat) break;
    const next = addDays(at, 1);
    const np = israelParts(next);
    at = israelTime(np.year, np.month, np.day, step.sendHour ?? 10, 0);
  }
  return at;
}

export async function enrollInSequence(sequenceId: string, customerId: string) {
  const seq = await db.sequence.findUnique({
    where: { id: sequenceId },
    include: { steps: { orderBy: { position: "asc" } } },
  });
  if (!seq || !seq.active || seq.steps.length === 0) return null;
  const s = await getSettings();
  const nextRunAt = stepRunAt(new Date(), seq.steps[0], s);
  return db.sequenceEnrollment.upsert({
    where: { sequenceId_customerId: { sequenceId, customerId } },
    create: { sequenceId, customerId, nextPosition: 0, nextRunAt },
    update: { status: "ACTIVE", nextPosition: 0, nextRunAt },
  });
}

export async function processSequences(limit = 50) {
  const s = await getSettings();
  const due = await db.sequenceEnrollment.findMany({
    where: { status: "ACTIVE", nextRunAt: { lte: new Date() } },
    take: limit,
    include: { sequence: { include: { steps: { orderBy: { position: "asc" }, include: { template: true } } } }, customer: true },
  });
  for (const e of due) {
    // claim
    const claimed = await db.sequenceEnrollment.updateMany({
      where: { id: e.id, nextRunAt: e.nextRunAt, status: "ACTIVE" },
      data: { nextRunAt: null },
    });
    if (claimed.count === 0) continue;
    const steps = e.sequence.steps;
    const step = steps[e.nextPosition];
    if (!step || !e.sequence.active) {
      await db.sequenceEnrollment.update({ where: { id: e.id }, data: { status: "COMPLETED" } });
      continue;
    }
    const body = step.body || step.template?.body || "";
    const subject = step.subject || step.template?.subject || null;
    const vars = await templateVars(e.customer);
    await scheduleMessage({
      customerId: e.customerId,
      channel: step.channel,
      body: renderTemplate(body, vars),
      subject: subject ? renderTemplate(subject, vars) : null,
      mediaUrl: step.template?.mediaUrl,
      templateId: step.templateId,
      bulk: true,
      purpose: `sequence:${e.sequenceId}`,
      enrollmentId: e.id,
    });
    const next = steps[e.nextPosition + 1];
    await db.sequenceEnrollment.update({
      where: { id: e.id },
      data: next
        ? { nextPosition: e.nextPosition + 1, nextRunAt: stepRunAt(new Date(), next, s) }
        : { nextPosition: e.nextPosition + 1, status: "COMPLETED" },
    });
  }
  return due.length;
}
