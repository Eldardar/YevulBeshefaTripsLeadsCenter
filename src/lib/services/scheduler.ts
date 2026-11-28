import { processDueMessages } from "./outbound";
import { processSequences } from "./sequences";

let running = false;

export async function runTick() {
  if (running) return { skipped: true };
  running = true;
  try {
    const sequences = await processSequences();
    const messages = await processDueMessages();
    return { sequences, messages };
  } finally {
    running = false;
  }
}
