import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

// Media library for the image picker (admins only)
export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return Response.json({ error: "אין הרשאה" }, { status: 403 });
  const rows = await db.siteMedia.findMany({ select: { id: true, fileName: true, alt: true }, orderBy: { createdAt: "desc" }, take: 300 });
  return Response.json(rows.map((m) => ({ ...m, url: `/media/${m.id}/${encodeURIComponent(m.fileName)}` })));
}
