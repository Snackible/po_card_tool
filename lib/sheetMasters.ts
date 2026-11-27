import { createHash } from "node:crypto";
import { insertRows, isSheetsConfigured, listTabs, readTab, updateCells, writeRows } from "./googleSheets";
import type { Product, Vendor, VendorAddress } from "./types";
import { DEFAULT_GST } from "./po";

// Vendors and products are read live from the "Master Vendor" tab of the shared Google
// Sheet and kept only in memory (never copied into the database), so the sheet stays the
// single source of truth; edits made in the app are written straight back to it. One sheet row = one product of one vendor; rows are grouped
// into vendors by Vendor CODE (or by name when a row has no code).
const TAB_GID = Number(process.env.GOOGLE_SHEET_GID ?? 1214050840);
const TTL_MS = 5 * 60 * 1000;

export type SheetMasters = { vendors: Vendor[]; products: Product[]; fetchedAt: string; tabTitle: string };

declare global {
  var _sheetMastersCache: { data: SheetMasters; at: number } | undefined;
}

const clean = (v: unknown) => String(v ?? "").replace(/\r/g, "").trim();
const oneLine = (v: unknown) => clean(v).replace(/\s+/g, " ");
const key = (v: unknown) => oneLine(v).toLowerCase();
const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 10);

const STATES = /^(maharashtra|gujarat|karnataka|rajasthan|tamil nadu|telangana|delhi|haryana|uttar pradesh|west bengal|goa|kerala|punjab|madhya pradesh|india|mh)\.?$/i;

/** Best-effort "City - PIN" from a free-text Indian address (e.g. "Thane - 401107"). */
export function cityFromAddress(address: string): string {
  const parts = address
    .split(/[,\n]/)
    .map((p) => p.trim().replace(/\.$/, ""))
    .filter(Boolean);
  const pinIdx = parts.findIndex((p) => /\b\d{3}\s?\d{3}\b/.test(p));
  if (pinIdx < 0) return "";
  const pin = parts[pinIdx].match(/\b(\d{3})\s?(\d{3})\b/)!;
  const pinText = pin[1] + pin[2];
  const sameSegment = parts[pinIdx].replace(pin[0], "").replace(/[-–:\s]+$/, "").replace(/^[-–:\s]+/, "").trim();
  if (sameSegment && !STATES.test(sameSegment)) return `${sameSegment.replace(/\s*-\s*$/, "")} - ${pinText}`;
  for (let i = pinIdx - 1; i >= 0; i--) {
    if (!STATES.test(parts[i])) return `${parts[i]} - ${pinText}`;
  }
  return pinText;
}

// A blank or unreadable GST cell falls back to the 5% default.
function parsePercent(v: unknown): number {
  const text = clean(v).replace("%", "");
  const n = Number(text);
  return text && Number.isFinite(n) ? n : DEFAULT_GST;
}

function parseRate(v: unknown): number {
  const n = Number(clean(v).replace(/[₹,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/** Turns the tab's rows into vendors (with de-duplicated addresses) and their products. */
export function parseMasterRows(rows: string[][]): { vendors: Vendor[]; products: Product[] } {
  const headerIdx = rows.findIndex((r) => r.some((c) => /vendor\s*name/i.test(String(c))));
  if (headerIdx < 0) return { vendors: [], products: [] };
  const header = rows[headerIdx].map((h) => key(h));
  const col = (re: RegExp) => header.findIndex((h) => re.test(h));
  const C = {
    category: col(/^category/),
    code: col(/vendor\s*code/),
    name: col(/vendor\s*name/),
    address: col(/vendor\s*address/),
    poc: col(/^poc/),
    phone: col(/contact\s*number/),
    email: col(/email/),
    gstNo: col(/gst\s*number/),
    product: col(/product\s*name/),
    rate: col(/^rate$/),
    gst: col(/^gst$/),
  };
  const at = (r: string[], i: number) => (i >= 0 ? r[i] : "");

  const vendors = new Map<string, Vendor>();
  const products: Product[] = [];
  const seenProducts = new Set<string>();

  // Rows missing a Vendor CODE belong to the coded vendor with the same name, if there is one.
  const codeByName = new Map<string, string>();
  for (const r of rows.slice(headerIdx + 1)) {
    const c = oneLine(at(r, C.code));
    if (c && oneLine(at(r, C.name))) codeByName.set(key(at(r, C.name)), c);
  }

  for (const r of rows.slice(headerIdx + 1)) {
    const name = oneLine(at(r, C.name));
    if (!name) continue;
    const code = oneLine(at(r, C.code)) || codeByName.get(name.toLowerCase()) || "";
    const vKey = code ? `code:${code.toLowerCase()}` : `name:${name.toLowerCase()}`;
    const vendorId = `sheet-${code ? code : hash(name.toLowerCase())}`;

    let v = vendors.get(vKey);
    if (!v) {
      v = {
        id: vendorId,
        source: "sheet",
        shortName: name,
        name,
        companyName: name,
        email: "",
        vendorNo: code,
        contactPerson: "",
        addresses: [],
      };
      vendors.set(vKey, v);
    }
    v.email ||= oneLine(at(r, C.email));
    v.contactPerson ||= oneLine(at(r, C.poc));

    const address = clean(at(r, C.address)).replace(/\n{2,}/g, "\n");
    const phone = oneLine(at(r, C.phone));
    const gstNo = oneLine(at(r, C.gstNo)).toUpperCase();
    if (address) {
      const existing = v.addresses.find((a) => key(a.address) === key(address));
      if (existing) {
        existing.phone ||= phone;
        existing.gstNo ||= gstNo;
      } else {
        const city = cityFromAddress(address);
        const addr: VendorAddress = { id: `${vendorId}-${hash(key(address))}`, label: city || `Address ${v.addresses.length + 1}`, address, city, phone, gstNo };
        v.addresses.push(addr);
      }
    }

    const product = oneLine(at(r, C.product));
    if (product) {
      const pid = `${vendorId}-p-${hash(product.toLowerCase())}`;
      if (seenProducts.has(pid)) continue;
      seenProducts.add(pid);
      products.push({
        id: pid,
        source: "sheet",
        vendorId,
        description: product,
        unitPrice: parseRate(at(r, C.rate)),
        gstPercent: parsePercent(at(r, C.gst)),
        category: oneLine(at(r, C.category)).replace(/^dipsters/i, "Dipsters"),
      });
    }
  }
  return { vendors: [...vendors.values()], products };
}

export async function getSheetMasters(force = false): Promise<SheetMasters | null> {
  if (!isSheetsConfigured) return null;
  const hit = globalThis._sheetMastersCache;
  if (!force && hit && Date.now() - hit.at < TTL_MS) return hit.data;
  try {
    const tabs = await listTabs();
    const tab = tabs.find((t) => t.sheetId === TAB_GID) ?? tabs.find((t) => /master\s*vendor/i.test(t.title));
    if (!tab) throw new Error("Master vendor tab not found");
    const parsed = parseMasterRows(await readTab(tab.title));
    const data: SheetMasters = { ...parsed, fetchedAt: new Date().toISOString(), tabTitle: tab.title };
    globalThis._sheetMastersCache = { data, at: Date.now() };
    return data;
  } catch (err) {
    console.error("[sheet] could not read vendor master sheet", err);
    // Serve the last good copy rather than nothing if the sheet is briefly unreachable.
    return hit?.data ?? null;
  }
}

// ---------- Writing back to the sheet ----------

export type NewSheetProduct = { description: string; unitPrice: number; gstPercent: number; category?: string };
export type NewSheetVendor = Pick<Vendor, "name" | "companyName" | "email" | "contactPerson"> & {
  addresses: Pick<VendorAddress, "address" | "phone" | "gstNo">[];
};
/** An edit made in the app to something read from the sheet: what the app showed, and what it should become. */
export type SheetEdit<T> = { before: T; after: T };

type Field = "sr" | "category" | "code" | "name" | "address" | "poc" | "phone" | "email" | "gstNo" | "product" | "rate" | "gst" | "final";
type Row = Partial<Record<Field, string | number>>;
type MasterTab = { title: string; sheetId: number; rows: string[][]; formulas: string[][]; headerIdx: number; col: Record<Field, number> };

const TEXT_FIELDS: Field[] = ["name", "address", "poc", "phone", "email", "gstNo", "product", "category"];
// Typed-in text stays text: phone/GST numbers keep leading zeros and nothing is read as a formula.
const asText = (v: string | number) => (typeof v === "string" && /^\s*([=+\-@]|\d)/.test(v) ? `'${v}` : v);

// Sheet writes are serialized so two saves can't claim the same Sr No / vendor code or edit stale rows.
let writeChain: Promise<unknown> = Promise.resolve();
function serialized<T>(run: () => Promise<T>): Promise<T> {
  const p = writeChain.then(run, run);
  writeChain = p.catch(() => {});
  return p;
}

async function openMasterTab(withFormulas = false): Promise<MasterTab> {
  const tabs = await listTabs();
  const tab = tabs.find((t) => t.sheetId === TAB_GID) ?? tabs.find((t) => /master\s*vendor/i.test(t.title));
  if (!tab) throw new Error("Master vendor tab not found");
  const [rows, formulas] = await Promise.all([
    readTab(tab.title),
    withFormulas ? readTab(tab.title, "FORMULA") : Promise.resolve([] as string[][]),
  ]);
  const headerIdx = rows.findIndex((r) => r.some((c) => /vendor\s*name/i.test(String(c))));
  if (headerIdx < 0) throw new Error("Header row not found in the vendor sheet");
  const header = rows[headerIdx].map((h) => key(h));
  const find = (re: RegExp) => header.findIndex((h) => re.test(h));
  const col: Record<Field, number> = {
    sr: find(/^sr/),
    category: find(/^category/),
    code: find(/vendor\s*code/),
    name: find(/vendor\s*name/),
    address: find(/vendor\s*address/),
    poc: find(/^poc/),
    phone: find(/contact\s*number/),
    email: find(/email/),
    gstNo: find(/gst\s*number/),
    product: find(/product\s*name/),
    rate: find(/^rate$/),
    gst: find(/^gst$/),
    final: find(/final/),
  };
  return { title: tab.title, sheetId: tab.sheetId, rows, formulas, headerIdx, col };
}

/** Writes rows after the last vendor row; the category list kept further down the tab is left alone. */
async function appendRows(t: MasterTab, built: Row[]): Promise<void> {
  if (!built.length) return;
  const { rows, headerIdx, col } = t;
  let lastDataRow = headerIdx + 1;
  rows.forEach((r, i) => {
    if (i > headerIdx && oneLine(r[col.name])) lastDataRow = i + 1;
  });
  const width = Math.max(...Object.values(col)) + 1;
  const values = built.map((r) => {
    const out: (string | number)[] = new Array(width).fill("");
    for (const [k, v] of Object.entries(r) as [Field, string | number][]) {
      if (col[k] >= 0 && v !== undefined) out[col[k]] = TEXT_FIELDS.includes(k) ? asText(v) : v;
    }
    return out;
  });
  const start = lastDataRow + 1;
  const blocked = values.some((_, i) => (rows[start - 1 + i] ?? []).some((c) => String(c).trim()));
  if (blocked) await insertRows(t.sheetId, start, values.length);
  await writeRows(t.title, start, values);
}

function counters(t: MasterTab) {
  const { rows, headerIdx, col } = t;
  let sr = Math.max(0, ...rows.slice(headerIdx + 1).map((r) => Number(r[col.sr])).filter((n) => Number.isFinite(n)));
  const codeNums = rows.map((r) => /^SUP-(\d+)$/i.exec(oneLine(r[col.code]))?.[1]).filter(Boolean).map(Number);
  return { nextSr: () => ++sr, nextCode: `SUP-${String(Math.max(0, ...codeNums) + 1).padStart(2, "0")}` };
}

function productCells(p: NewSheetProduct): Row {
  const gst = Number.isFinite(p.gstPercent) ? p.gstPercent : DEFAULT_GST;
  return {
    product: p.description,
    rate: p.unitPrice,
    gst: `${gst}%`,
    final: Math.round(p.unitPrice * (1 + gst / 100) * 10000) / 10000,
    category: p.category ?? "",
  };
}

type VendorBits = Pick<Vendor, "vendorNo" | "name" | "companyName" | "contactPerson" | "email">;
const vendorRow = (vendor: VendorBits, a?: Pick<VendorAddress, "address" | "phone" | "gstNo">): Row => ({
  code: vendor.vendorNo,
  name: vendor.companyName || vendor.name,
  address: a?.address ?? "",
  poc: vendor.contactPerson ?? "",
  phone: a?.phone ?? "",
  email: vendor.email,
  gstNo: a?.gstNo ?? "",
});

/** Adds a new vendor (one row per product, plus a row for each extra address) under the next SUP code. */
export function addVendorToSheet(vendor: NewSheetVendor, products: NewSheetProduct[] = []): Promise<string> {
  return serialized(async () => {
    const t = await openMasterTab();
    const { nextSr, nextCode } = counters(t);
    const v = { ...vendor, vendorNo: nextCode };
    const [first, ...others] = vendor.addresses.length ? vendor.addresses : [undefined];
    const out: Row[] = products.length
      ? products.map((p) => ({ sr: nextSr(), ...vendorRow(v, first), ...productCells(p) }))
      : [{ sr: nextSr(), ...vendorRow(v, first) }];
    for (const a of others) out.push({ sr: nextSr(), ...vendorRow(v, a) });
    await appendRows(t, out);
    globalThis._sheetMastersCache = undefined;
    return nextCode;
  });
}

/** Adds products to an existing sheet vendor, copying its details onto each new row like the sheet does. */
export function addProductsToSheet(vendor: Vendor, products: NewSheetProduct[]): Promise<void> {
  if (!products.length) return Promise.resolve();
  return serialized(async () => {
    const t = await openMasterTab();
    const { nextSr } = counters(t);
    await appendRows(t, products.map((p) => ({ sr: nextSr(), ...vendorRow(vendor, vendor.addresses[0]), ...productCells(p) })));
    globalThis._sheetMastersCache = undefined;
  });
}

/**
 * Applies edits made in the app to sheet vendors and products. Only the fields the user changed
 * are written, on every row they appear in (vendor details repeat on each product row), so
 * edits made in the sheet meanwhile to other fields are kept. Formula cells are left alone.
 * A new address for a vendor is added as a row of its own.
 */
export function editSheetRows(
  vendorEdits: SheetEdit<Vendor>[],
  productEdits: SheetEdit<Product>[]
): Promise<{ vendors: number; products: number }> {
  return serialized(async () => {
    const t = await openMasterTab(true);
    const { rows, formulas, headerIdx, col } = t;
    const at = (r: string[], f: Field) => (col[f] >= 0 ? (r[col[f]] ?? "") : "");

    // Same vendor grouping as parseMasterRows, so ids line up with what the app showed.
    const codeByName = new Map<string, string>();
    for (const r of rows.slice(headerIdx + 1)) {
      const c = oneLine(at(r, "code"));
      if (c && oneLine(at(r, "name"))) codeByName.set(key(at(r, "name")), c);
    }
    const dataRows = rows
      .map((r, i) => ({ r, row: i + 1 }))
      .slice(headerIdx + 1)
      .filter(({ r }) => oneLine(at(r, "name")))
      .map((x) => {
        const name = oneLine(at(x.r, "name"));
        const code = oneLine(at(x.r, "code")) || codeByName.get(name.toLowerCase()) || "";
        return { ...x, vendorId: `sheet-${code ? code : hash(name.toLowerCase())}` };
      });

    const cells = new Map<string, { row: number; col: number; value: string | number }>();
    const set = (row: number, f: Field, value: string | number) => {
      if (col[f] < 0) return;
      if (String(formulas[row - 1]?.[col[f]] ?? "").startsWith("=")) return;
      cells.set(`${row}:${f}`, { row, col: col[f], value: TEXT_FIELDS.includes(f) ? asText(value) : value });
    };
    const changed = (a: unknown, b: unknown) => String(a ?? "").trim() !== String(b ?? "").trim();
    const newRows: Row[] = [];
    const touched = { vendors: 0, products: 0 };

    for (const { before, after } of vendorEdits) {
      const own = dataRows.filter((d) => d.vendorId === before.id);
      if (!own.length) continue;
      let any = false;
      const name = (after.companyName || after.name).trim();
      if (name && changed(before.companyName || before.name, name)) {
        own.forEach((d) => set(d.row, "name", name));
        any = true;
      }
      if (changed(before.contactPerson, after.contactPerson)) {
        own.forEach((d) => set(d.row, "poc", (after.contactPerson ?? "").trim()));
        any = true;
      }
      if (changed(before.email, after.email)) {
        own.forEach((d) => set(d.row, "email", after.email.trim()));
        any = true;
      }
      for (const a of after.addresses) {
        const b = before.addresses.find((x) => x.id === a.id);
        if (!b) {
          if (a.address.trim()) {
            newRows.push(vendorRow({ ...after, companyName: name || before.companyName, vendorNo: before.vendorNo }, a));
            any = true;
          }
          continue;
        }
        const addrRows = own.filter((d) => key(at(d.r, "address")) === key(b.address));
        if (!addrRows.length) continue;
        if (a.address.trim() && changed(b.address, a.address)) {
          addrRows.forEach((d) => set(d.row, "address", a.address.trim()));
          any = true;
        }
        if (changed(b.phone, a.phone)) {
          addrRows.forEach((d) => set(d.row, "phone", a.phone.trim()));
          any = true;
        }
        if (changed(b.gstNo, a.gstNo)) {
          addrRows.forEach((d) => set(d.row, "gstNo", a.gstNo.trim().toUpperCase()));
          any = true;
        }
      }
      if (any) touched.vendors++;
    }

    for (const { before, after } of productEdits) {
      const prodRows = dataRows.filter((d) => d.vendorId === before.vendorId && key(at(d.r, "product")) === key(before.description));
      if (!prodRows.length) continue;
      const rateChanged = changed(before.unitPrice, after.unitPrice);
      const gstChanged = changed(before.gstPercent, after.gstPercent);
      const nameChanged = Boolean(after.description.trim()) && changed(before.description, after.description);
      const catChanged = changed(before.category, after.category);
      if (!rateChanged && !gstChanged && !nameChanged && !catChanged) continue;
      const next = productCells({ ...after, description: after.description.trim(), category: (after.category ?? "").trim() });
      for (const d of prodRows) {
        if (nameChanged) set(d.row, "product", next.product!);
        if (catChanged) set(d.row, "category", next.category!);
        if (rateChanged) set(d.row, "rate", next.rate!);
        if (gstChanged) set(d.row, "gst", next.gst!);
        if (rateChanged || gstChanged) {
          // Final rate cells are often "=K20*1.18": keep the formula, update its GST factor.
          const formula = String(formulas[d.row - 1]?.[col.final] ?? "");
          const simple = /^=\s*([A-Z]+\d+)\s*\*\s*[\d.]+\s*$/i.exec(formula);
          if (simple) {
            const factor = Math.round((1 + Number(after.gstPercent) / 100) * 10000) / 10000;
            cells.set(`${d.row}:final`, { row: d.row, col: col.final, value: `=${simple[1].toUpperCase()}*${factor}` });
          } else {
            set(d.row, "final", next.final!);
          }
        }
      }
      touched.products++;
    }

    await updateCells(t.title, [...cells.values()]);
    if (newRows.length) {
      const { nextSr } = counters(t);
      await appendRows(t, newRows.map((r) => ({ sr: nextSr(), ...r })));
    }
    globalThis._sheetMastersCache = undefined;
    return touched;
  });
}
