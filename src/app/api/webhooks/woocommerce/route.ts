import { NextResponse, type NextRequest } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { handleWooOrder, type WooOrder } from "@/lib/services/woocommerce";

/**
 * WooCommerce "Order created" / "Order updated" webhook (WooCommerce → Settings → Advanced → Webhooks).
 * Auth: WooCommerce signs the raw body with the webhook secret (header x-wc-webhook-signature),
 * which must equal WOOCOMMERCE_WEBHOOK_SECRET. What an order does in the CRM: src/lib/services/woocommerce.ts
 *
 * Always answers 200 once the signature is valid: WooCommerce disables a webhook after repeated failures,
 * so processing problems are recorded in the webhook log instead.
 */

function validSignature(raw: string, given: string | null) {
  const secret = process.env.WOOCOMMERCE_WEBHOOK_SECRET;
  if (!secret || !given) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(raw, "utf8").digest("base64"));
  const got = Buffer.from(given);
  return expected.length === got.length && timingSafeEqual(expected, got);
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  // Delivery test WooCommerce sends when the webhook is saved
  if (/^webhook_id=\d+$/.test(raw.trim())) return NextResponse.json({ ok: true, ping: true });
  if (!validSignature(raw, req.headers.get("x-wc-webhook-signature"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let order: WooOrder;
  try {
    order = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false, error: "invalid body" });
  }
  if (!order?.id || !order.status) return NextResponse.json({ ok: true, skipped: "not an order" });

  try {
    const result = await handleWooOrder(order);
    await db.webhookLog.create({ data: { endpoint: "woocommerce", payload: order as object, ok: true } });
    return NextResponse.json({ ok: true, ...(result as object) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.webhookLog.create({ data: { endpoint: "woocommerce", payload: order as object, ok: false, error: msg } });
    return NextResponse.json({ ok: false, error: msg });
  }
}
