import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { downloadMedia } from "@/lib/messaging/whatsapp-cloud";

// Streams media a customer sent on WhatsApp. Meta media needs the access token, so the browser can't load it directly.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  // Only ids we actually received – never let this proxy reach arbitrary Graph API paths
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const known = await db.interaction.findFirst({ where: { type: "WHATSAPP", meta: { path: ["waMedia", "id"], equals: id } }, select: { meta: true } });
  if (!known) return NextResponse.json({ error: "not found" }, { status: 404 });

  const res = await downloadMedia(id);
  if (!res.ok) return NextResponse.json({ error: res.status === 404 ? "המדיה כבר לא זמינה ב-WhatsApp" : "שגיאה בטעינת המדיה" }, { status: res.status });
  const filename = ((known.meta as { waMedia?: { filename?: string | null } }).waMedia?.filename ?? `whatsapp-${id}`).replace(/[\r\n"]/g, "");
  // Customer-supplied files: render only safe media types inline, everything else downloads
  const inline = /^(image\/(jpeg|png|webp|gif)|video\/|audio\/|application\/pdf)/.test(res.mime);
  return new Response(res.data, {
    headers: {
      "Content-Type": res.mime,
      "Content-Security-Policy": "sandbox",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
