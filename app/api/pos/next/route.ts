import { NextResponse } from "next/server";
import { nextSequence } from "@/lib/storage";

// GET /api/pos/next?date=YYYY-MM-DD[&exclude=<id>] -> { sequence }
export async function GET(req: Request) {
  const url = new URL(req.url);
  const date = url.searchParams.get("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  const exclude = url.searchParams.get("exclude") ?? undefined;
  return NextResponse.json({ sequence: await nextSequence(date, exclude) });
}
