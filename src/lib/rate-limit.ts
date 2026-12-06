import { headers } from "next/headers";

// Light abuse protection for public forms: per-IP sliding window, in memory (single instance).
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, number[]>();

export function rateLimited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (v.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
  return recent.length > MAX_PER_WINDOW;
}

export async function clientIp() {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
}

// Bots fill the hidden "website" field or submit faster than a person could
export const MIN_FILL_MS = 2000;
export function looksLikeBot(fd: FormData) {
  if (fd.get("website")) return true;
  const startedAt = Number(fd.get("t") ?? 0);
  return !startedAt || Date.now() - startedAt < MIN_FILL_MS;
}
