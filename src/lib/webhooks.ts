import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { db } from "./db";

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// Shared-secret auth for inbound webhooks: header `x-api-key` or `?key=` (for services that can't set headers)
export function webhookHandler(endpoint: string, handle: (body: Record<string, unknown>, req: NextRequest) => Promise<unknown>) {
  return async (req: NextRequest) => {
    const expected = process.env.WEBHOOK_API_KEY;
    const given = req.headers.get("x-api-key") ?? req.nextUrl.searchParams.get("key") ?? "";
    if (!expected || !safeEqual(given, expected)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

    let body: Record<string, unknown> = {};
    try {
      const ct = req.headers.get("content-type") ?? "";
      if (ct.includes("application/json")) body = await req.json();
      else if (ct.includes("form")) body = Object.fromEntries((await req.formData()).entries()) as Record<string, unknown>;
      else body = JSON.parse((await req.text()) || "{}");
    } catch {
      return NextResponse.json({ error: "invalid body" }, { status: 400 });
    }

    try {
      const result = await handle(body, req);
      await db.webhookLog.create({ data: { endpoint, payload: body as object, ok: true } });
      return NextResponse.json({ ok: true, ...(result as object) });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await db.webhookLog.create({ data: { endpoint, payload: body as object, ok: false, error: msg } });
      return NextResponse.json({ ok: false, error: msg }, { status: 422 });
    }
  };
}

export const s = (v: unknown): string | null => (v == null || v === "" ? null : String(v).trim());
export const b = (v: unknown): boolean => v === true || v === "true" || v === "1" || v === 1 || v === "on" || v === "yes" || v === "כן";
export const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === "string" && v ? v.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean) : []);
