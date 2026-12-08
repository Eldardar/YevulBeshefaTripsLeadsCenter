import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleIcreditIpn } from "@/lib/services/payments";

// iCredit IPN (payment notification). iCredit doesn't sign IPNs, so nothing here is trusted as-is:
// the sale is confirmed with iCredit's Verify call (for the amount stored in our PaymentLink) before
// the order is credited. Handling is idempotent because iCredit resends when it doesn't get a 200 quickly.

// Never stored: the card token could be used for new charges
const SECRET_KEYS = ["TransactionToken", "TransactionCardHolderId", "IdNumber", "GroupPrivateToken"];

async function readBody(req: NextRequest): Promise<Record<string, unknown>> {
  const text = await req.text();
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("application/json") || text.trim().startsWith("{")) return JSON.parse(text || "{}");
  return Object.fromEntries(new URLSearchParams(text));
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await readBody(req);
  } catch {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }
  const logged = Object.fromEntries(Object.entries(body).filter(([k]) => !SECRET_KEYS.includes(k)));
  try {
    const result = await handleIcreditIpn(body, req.nextUrl.searchParams.get("link"));
    await db.webhookLog.create({ data: { endpoint: "icredit", payload: logged as object, ok: true } });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[icredit ipn]", msg);
    await db.webhookLog.create({ data: { endpoint: "icredit", payload: logged as object, ok: false, error: msg } });
    // Non-200 so iCredit retries (e.g. a transient Verify failure)
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
