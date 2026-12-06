import { db } from "@/lib/db";

// Images uploaded in the website admin (public). Immutable: a changed image gets a new id.
export async function GET(_: Request, { params }: { params: Promise<{ id: string; name: string }> }) {
  const { id } = await params;
  const m = await db.siteMedia.findUnique({ where: { id } });
  if (!m) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(m.data), {
    headers: {
      "Content-Type": m.mimeType,
      "Content-Length": String(m.size),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
