export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.SCHEDULER_ENABLED === "false") return;
  const { runTick } = await import("./lib/services/scheduler");
  const g = globalThis as unknown as { __tbScheduler?: NodeJS.Timeout };
  if (g.__tbScheduler) return;
  g.__tbScheduler = setInterval(() => {
    runTick().catch((e) => console.error("[scheduler]", e));
  }, 60_000);
  console.log("[scheduler] started (every 60s)");
}
