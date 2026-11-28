import { NextResponse, type NextRequest } from "next/server";
import { runTick } from "@/lib/services/scheduler";

// External trigger for the scheduler (e.g. a Railway cron service) – header: x-cron-secret
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("x-cron-secret") !== secret) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await runTick());
}
