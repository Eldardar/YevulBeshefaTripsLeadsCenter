import { processDueMessages } from "./outbound";
import { processSequences } from "./sequences";
import { notifyDueTasks, processNotificationEmails } from "./notifications";
import { processStalledCheckouts } from "./checkout-progress";

let running = false;

export async function runTick() {
  if (running) return { skipped: true };
  running = true;
  try {
    const sequences = await processSequences();
    const messages = await processDueMessages();
    const dueTasks = await notifyDueTasks();
    const notificationEmails = await processNotificationEmails();
    const stalledCheckouts = await processStalledCheckouts();
    return { sequences, messages, dueTasks, notificationEmails, stalledCheckouts };
  } finally {
    running = false;
  }
}
