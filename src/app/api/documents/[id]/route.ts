import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { detectFileType } from "@/lib/documents";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const doc = await db.document.findUnique({ where: { id } });
  if (!doc) return NextResponse.json({ error: "not found" }, { status: 404 });
  await db.documentAccess.create({ data: { documentId: doc.id, orderId: doc.orderId, kind: doc.kind, userId: user.id } });

  // Customers send these files: only real images and PDFs open in the browser, anything else downloads.
  // The type comes from the content, so files saved before uploads were checked are covered too.
  const type = detectFileType(doc.data);
  return new Response(new Uint8Array(doc.data), {
    headers: {
      "Content-Type": type?.mime ?? "application/octet-stream",
      "Content-Disposition": `${type?.inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // Browsers' PDF viewers don't open in a sandbox
      ...(type?.mime === "application/pdf" ? {} : { "Content-Security-Policy": "sandbox" }),
    },
  });
}
