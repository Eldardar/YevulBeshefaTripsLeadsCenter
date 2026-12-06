import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

// Image upload for the website admin. Returns { id, url }. Admins only.
// SVG is refused (it can carry scripts); the served file also gets a sandbox CSP.
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };
const MAX = 8 * 1024 * 1024;

// Magic bytes, so a renamed file can't pass as an image
function sniff(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  const ascii = (o: number, n: number) => String.fromCharCode(...b.slice(o, o + n));
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "image/webp";
  if (ascii(4, 4) === "ftyp" && /avi[fs]/.test(ascii(8, 4))) return "image/avif";
  return null;
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return Response.json({ error: "אין הרשאה" }, { status: 403 });
  // Same-origin only (the session cookie is SameSite=Lax, this blocks cross-site form posts too)
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return Response.json({ error: "Bad origin" }, { status: 403 });

  const fd = await req.formData().catch(() => null);
  const file = fd?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "לא נבחר קובץ" }, { status: 400 });
  if (file.size > MAX) return Response.json({ error: "הקובץ גדול מ-8MB" }, { status: 400 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniff(bytes);
  if (!mime || !TYPES[mime]) return Response.json({ error: "ניתן להעלות רק תמונות JPG, PNG, WEBP, GIF או AVIF" }, { status: 400 });

  const base =
    file.name
      .replace(/\.[^.]*$/, "")
      .replace(/[^\p{L}\p{N}_-]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "image";
  const fileName = `${base}.${TYPES[mime]}`;
  const alt = typeof fd?.get("alt") === "string" ? String(fd.get("alt")).slice(0, 200) : null;
  const m = await db.siteMedia.create({ data: { fileName, mimeType: mime, size: bytes.length, data: Buffer.from(bytes), alt }, select: { id: true } });
  return Response.json({ id: m.id, url: `/media/${m.id}/${encodeURIComponent(fileName)}` });
}
