import { NextResponse } from "next/server";
import { DuplicatePONumberError, deletePO, getPO, updatePO } from "@/lib/storage";
import { parseDraft } from "@/lib/validate";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const po = await getPO(id);
  if (!po) return NextResponse.json({ error: "PO not found" }, { status: 404 });
  return NextResponse.json(po);
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const draft = parseDraft(await req.json().catch(() => null));
  if (typeof draft === "string") return NextResponse.json({ error: draft }, { status: 400 });
  let meta;
  try {
    meta = await updatePO(id, draft);
  } catch (e) {
    if (e instanceof DuplicatePONumberError) {
      return NextResponse.json({ error: e.message, nextSequence: e.nextSequence }, { status: 409 });
    }
    throw e;
  }
  if (!meta) return NextResponse.json({ error: "PO not found" }, { status: 404 });
  return NextResponse.json(meta);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await deletePO(id);
  return NextResponse.json({ ok: true });
}
