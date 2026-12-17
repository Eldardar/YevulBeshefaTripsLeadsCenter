/**
 * One-time YCloud setup. Secrets never appear on screen or in logs.
 *
 *   npm run ycloud:setup                  – check the key, pick the WhatsApp number, create/update the webhook
 *   npm run ycloud:setup -- --railway     – …and also store the YCLOUD_* variables in Railway (production)
 *
 * The API key is taken from YCLOUD_API_KEY in .env, or asked for with hidden input and saved to .env.
 * The webhook signing secret is returned by YCloud when the endpoint is created and is stored the same way.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";

const BASE = "https://api.ycloud.com/v2";
const ENV_FILE = ".env";
const EVENTS = ["whatsapp.inbound_message.received", "whatsapp.message.updated", "whatsapp.smb.message.echoes", "whatsapp.smb.history"];
const toRailway = process.argv.includes("--railway");
const WEBHOOK_URL = process.env.YCLOUD_WEBHOOK_URL ?? "https://yevulbeshefatripsleadscenter-production.up.railway.app/api/webhooks/ycloud";

const mask = (s: string) => (s.length > 8 ? `${s.slice(0, 4)}…${s.slice(-2)}` : "…");

function readEnv(): Record<string, string> {
  if (!existsSync(ENV_FILE)) return {};
  return Object.fromEntries(
    readFileSync(ENV_FILE, "utf8")
      .split("\n")
      .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
      .filter(Boolean)
      .map((m) => [m![1], m![2].replace(/^"|"$/g, "")]),
  );
}

function writeEnv(vars: Record<string, string>) {
  let text = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : "";
  for (const [k, v] of Object.entries(vars)) {
    const line = `${k}="${v}"`;
    text = new RegExp(`^${k}=.*$`, "m").test(text) ? text.replace(new RegExp(`^${k}=.*$`, "m"), line) : `${text.replace(/\n?$/, "\n")}${line}\n`;
  }
  writeFileSync(ENV_FILE, text, { mode: 0o600 });
}

function hiddenPrompt(question: string): Promise<string> {
  let muted = false;
  const out = new Writable({ write: (chunk, _enc, cb) => (muted || process.stdout.write(chunk), cb()) });
  const rl = createInterface({ input: process.stdin, output: out, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer.trim());
    });
    muted = true;
  });
}

async function api<T>(key: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${BASE}${path}`, { method, headers: { "X-API-Key": key, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${json.error?.message ?? ""}`);
  return json;
}

async function main() {
  const env = readEnv();
  let key = process.env.YCLOUD_API_KEY || env.YCLOUD_API_KEY || "";
  if (!key) key = await hiddenPrompt("Paste the YCloud API key (input is hidden): ");
  if (!key) throw new Error("No API key");

  const numbers = await api<{ items?: { phoneNumber: string; wabaId: string; verifiedName?: string; status?: string; qualityRating?: string }[] }>(key, "GET", "/whatsapp/phoneNumbers?limit=100");
  const items = numbers.items ?? [];
  console.log(`API key ${mask(key)} works. WhatsApp numbers in YCloud: ${items.length}`);
  for (const n of items) console.log(`  ${n.phoneNumber}  ${n.verifiedName ?? ""}  status=${n.status}  quality=${n.qualityRating}  waba=${n.wabaId}`);
  const wanted = process.env.YCLOUD_WHATSAPP_FROM || env.YCLOUD_WHATSAPP_FROM;
  const number = wanted ? items.find((n) => n.phoneNumber === wanted) : items.length === 1 ? items[0] : undefined;
  if (!number) throw new Error(items.length ? "Several numbers – set YCLOUD_WHATSAPP_FROM to the one to use" : "No WhatsApp number connected yet – finish Coexistence onboarding first");

  const balance = await api<{ amount?: number; currency?: string }>(key, "GET", "/balance").catch(() => null);
  if (balance) console.log(`Wallet balance: ${balance.amount} ${balance.currency}`);

  // Webhook: reuse an endpoint with our URL (rotate its secret – YCloud returns secrets only on create/rotate)
  const list = await api<{ items?: { id: string; url: string }[] }>(key, "GET", "/webhookEndpoints");
  const existing = (list.items ?? []).find((e) => e.url === WEBHOOK_URL);
  let secret: string;
  if (existing) {
    await api(key, "PATCH", `/webhookEndpoints/${existing.id}`, { enabledEvents: EVENTS, status: "active" });
    secret = (await api<{ secret: string }>(key, "POST", `/webhookEndpoints/${existing.id}/rotateSecret`)).secret;
    console.log(`Webhook ${existing.id} updated (${WEBHOOK_URL}), secret rotated`);
  } else {
    const ep = await api<{ id: string; secret: string }>(key, "POST", "/webhookEndpoints", { url: WEBHOOK_URL, enabledEvents: EVENTS, status: "active", description: "Tiyulim Beshefa CRM" });
    secret = ep.secret;
    console.log(`Webhook ${ep.id} created → ${WEBHOOK_URL}`);
  }
  console.log(`Events: ${EVENTS.join(", ")}`);

  const vars = { YCLOUD_API_KEY: key, YCLOUD_WHATSAPP_FROM: number.phoneNumber, YCLOUD_WABA_ID: number.wabaId, YCLOUD_WEBHOOK_SECRET: secret };
  writeEnv(vars);
  console.log(`Saved to ${ENV_FILE}: ${Object.keys(vars).join(", ")}`);

  if (toRailway) {
    // Values go through argv of a local child process only; nothing is echoed
    execFileSync("railway", ["variables", "--skip-deploys", ...Object.entries(vars).flatMap(([k, v]) => ["--set", `${k}=${v}`])], { stdio: ["ignore", "ignore", "inherit"] });
    console.log("Saved to Railway (production). Redeploy to apply.");
  }
}

main().catch((e) => {
  console.error(`ycloud-setup failed: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
