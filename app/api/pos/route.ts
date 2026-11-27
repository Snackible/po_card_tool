import { NextResponse } from "next/server";
import { DuplicatePONumberError, createPO, listPOs } from "@/lib/storage";
import { parseDraft } from "@/lib/validate";

export async function GET() {
  return NextResponse.json(await listPOs());
}

export async function POST(req: Request) {
  const draft = parseDraft(await req.json().catch(() => null));
  if (typeof draft === "string") return NextResponse.json({ error: draft }, { status: 400 });
  try {
    return NextResponse.json(await createPO(draft), { status: 201 });
  } catch (e) {
    if (e instanceof DuplicatePONumberError) {
      return NextResponse.json({ error: e.message, nextSequence: e.nextSequence }, { status: 409 });
    }
    throw e;
  }
}
