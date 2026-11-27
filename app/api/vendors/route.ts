import { NextResponse } from "next/server";
import { addVendor } from "@/lib/storage";
import { addVendorToSheet, getSheetMasters } from "@/lib/sheetMasters";
import { isSheetsConfigured } from "@/lib/googleSheets";
import { parseVendor } from "@/lib/validate";

// POST a vendor typed in on a PO ("New vendor"). It goes into the Google Sheet (the vendor
// master) under the next SUP code; only if the sheet isn't connected is it kept in the app's DB.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  const { id, ...input } = parseVendor(body as Record<string, unknown>);
  void id;
  if (!input.name.trim() && !input.companyName.trim()) {
    return NextResponse.json({ error: "Vendor needs a name" }, { status: 400 });
  }
  if (!isSheetsConfigured) return NextResponse.json(await addVendor(input), { status: 201 });

  try {
    const code = await addVendorToSheet(input);
    const sheet = await getSheetMasters(true);
    const created = sheet?.vendors.find((v) => v.vendorNo === code);
    if (!created) throw new Error("Vendor was written but could not be read back");
    return NextResponse.json({ ...created, savedTo: "sheet" }, { status: 201 });
  } catch (err) {
    console.error("[vendors] could not add vendor to the sheet", err);
    return NextResponse.json({ error: "Couldn't add the vendor to the Google Sheet. Try again." }, { status: 502 });
  }
}
