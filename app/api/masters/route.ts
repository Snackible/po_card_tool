import { NextResponse } from "next/server";
import { getAllMasters, getMasters, saveMasters } from "@/lib/storage";
import { addProductsToSheet, addVendorToSheet, editSheetRows, getSheetMasters, type NewSheetProduct } from "@/lib/sheetMasters";
import { isSheetsConfigured } from "@/lib/googleSheets";
import { parseMasters, parseSheetEdits } from "@/lib/validate";
import type { Product } from "@/lib/types";

// GET -> everything the PO form can pick from (sheet + app-kept). ?refresh=1 re-reads the sheet.
// PUT -> saves the app-kept masters. Vendors added on the Vendors & Products page, new
//        products for a sheet vendor, and edits to sheet vendors/products (body.sheetEdits)
//        are written to the Google Sheet instead of the DB.
export async function GET(req: Request) {
  const refresh = new URL(req.url).searchParams.get("refresh") === "1";
  return NextResponse.json(await getAllMasters(refresh));
}

const toSheetProduct = (p: Product): NewSheetProduct => ({
  description: p.description,
  unitPrice: p.unitPrice,
  gstPercent: p.gstPercent,
  category: p.category ?? "",
});

export async function PUT(req: Request) {
  const body = await req.json().catch(() => null);
  const masters = parseMasters(body);
  if (typeof masters === "string") return NextResponse.json({ error: masters }, { status: 400 });
  const edits = parseSheetEdits((body as Record<string, unknown>).sheetEdits);

  const pushed = { vendors: 0, products: 0 };
  const updated = { vendors: 0, products: 0 };
  let sheetError: string | null = null;

  // Edits to vendors/products that live in the sheet go straight back to their rows.
  if (isSheetsConfigured && (edits.vendors.length || edits.products.length)) {
    try {
      Object.assign(updated, await editSheetRows(edits.vendors, edits.products));
    } catch (err) {
      console.error("[masters] could not update the sheet", err);
      sheetError = "Your edits couldn't be written to the Google Sheet. Please try again.";
    }
  }

  if (isSheetsConfigured) {
    const before = await getMasters();
    const known = new Set([...before.vendors.map((v) => v.id), ...before.products.map((p) => p.id)]);
    const newVendors = masters.vendors.filter((v) => !known.has(v.id) && (v.name.trim() || v.companyName.trim()));
    const newProducts = masters.products.filter((p) => !known.has(p.id) && p.description.trim());
    const sheet = await getSheetMasters();
    const sheetVendor = new Map((sheet?.vendors ?? []).map((v) => [v.id, v]));
    const moved = new Set<string>();

    try {
      for (const v of newVendors) {
        const own = newProducts.filter((p) => p.vendorId === v.id);
        await addVendorToSheet({ ...v, addresses: v.addresses.filter((a) => a.address.trim() || a.phone.trim() || a.gstNo.trim()) }, own.map(toSheetProduct));
        moved.add(v.id);
        own.forEach((p) => moved.add(p.id));
        pushed.vendors++;
        pushed.products += own.length;
      }
      const byVendor = new Map<string, Product[]>();
      for (const p of newProducts) {
        if (moved.has(p.id) || !p.vendorId || !sheetVendor.has(p.vendorId)) continue;
        byVendor.set(p.vendorId, [...(byVendor.get(p.vendorId) ?? []), p]);
      }
      for (const [vendorId, list] of byVendor) {
        await addProductsToSheet(sheetVendor.get(vendorId)!, list.map(toSheetProduct));
        list.forEach((p) => moved.add(p.id));
        pushed.products += list.length;
      }
    } catch (err) {
      console.error("[masters] could not write to the sheet", err);
      sheetError ??= "Some new vendors or products couldn't be written to the Google Sheet; they were kept in the app instead.";
    }
    masters.vendors = masters.vendors.filter((v) => !moved.has(v.id));
    masters.products = masters.products.filter((p) => !moved.has(p.id));
  }

  await saveMasters(masters);
  return NextResponse.json({ masters: await getMasters(), pushed, updated, sheetError });
}
