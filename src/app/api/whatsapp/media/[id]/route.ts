import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { downloadMedia as ycloudDownload } from "@/lib/messaging/ycloud";
import { downloadMedia as metaDownload } from "@/lib/messaging/whatsapp-cloud";

type StoredMedia = { id: string; filename?: string | null; link?: string };

// Streams media a customer sent on WhatsApp. Provider media needs our API key, so the browser can't load it directly.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!/^[A-Za-z0-9_.:-]{1,200}$/.test(id)) return NextResponse.json({ error: "not found" }, { status: 404 });
  // Only media we actually received – the proxy never reaches arbitrary provider paths
  const known = await db.interaction.findFirst({ where: { type: "WHATSAPP", meta: { path: ["waMedia", "id"], equals: id } }, select: { meta: true } });
  if (!known) return NextResponse.json({ error: "not found" }, { status: 404 });
  const media = (known.meta as { waMedia: StoredMedia }).waMedia;

  // YCloud media carries a download link; media received earlier through Meta's Cloud API has only a numeric id
  const res = media.link ? await ycloudDownload(media.link) : /^\d+$/.test(id) ? await metaDownload(id) : ({ ok: false, status: 404 } as const);
  if (!res.ok) return NextResponse.json({ error: res.status === 404 ? "המדיה כבר לא זמינה ב-WhatsApp" : "שגיאה בטעינת המדיה" }, { status: res.status });
  const filename = (media.filename ?? `whatsapp-${id}`).replace(/[\r\n"]/g, "");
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
