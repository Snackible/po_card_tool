import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { brotliCompressSync, brotliDecompressSync, constants as zlibConstants } from "node:zlib";
import { Binary } from "mongodb";
import { isDbConfigured, getDb } from "./mongo";
import { computeTotals, formatPONumber, periodKey } from "./po";
import { getSheetMasters } from "./sheetMasters";
import type { Masters, PODraft, POMeta, PORecord, Vendor, VendorAddress } from "./types";

// Primary storage is MongoDB when MONGODB_URI is set (saved POs compressed, see packPO); otherwise everything lives in JSON
// files under data/ (gitignored — the GitHub repo is public and this data has vendor
// contact details and GST numbers). On first run the masters are seeded from
// data/seed-masters.json if present, else start empty.
const LOCAL_DIR = path.join(process.cwd(), "data");
const LOCAL_MASTERS = path.join(LOCAL_DIR, "masters.json");
const LOCAL_SEED = path.join(LOCAL_DIR, "seed-masters.json");
const LOCAL_POS_DIR = path.join(LOCAL_DIR, "pos");

export const EMPTY_MASTERS: Masters = {
  company: {
    headerName: "",
    buyer: "",
    defaultDeliverTo: "",
    defaultPaymentTerms: "",
    defaultShipVia: "",
    defaultQtyUnit: "KGS",
  },
  vendors: [],
  shipTos: [],
  products: [],
};

async function readJsonFile<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, "utf-8")) as T;
  } catch {
    return fallback;
  }
}

async function writeJsonFile(file: string, data: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, 2));
}

type ConfigDoc = { _id: string } & Record<string, unknown>;
// Saved POs are stored compressed: the list/search fields stay readable (POMeta), and the
// full PO (lines, vendor and ship-to blocks...) is Brotli-compressed JSON in `z`.
// Documents saved before compression (no `z`) are still read, and converted on first use.
type PODoc = Omit<POMeta, "id"> & { _id: string; sequence?: number; z?: Binary; zv?: number } & Partial<Omit<PORecord, "id">>;

function packPO(po: PORecord): PODoc {
  const { id, ...rest } = po;
  const json = Buffer.from(JSON.stringify(rest));
  const z = brotliCompressSync(json, {
    params: {
      [zlibConstants.BROTLI_PARAM_MODE]: zlibConstants.BROTLI_MODE_TEXT,
      [zlibConstants.BROTLI_PARAM_QUALITY]: 11,
      [zlibConstants.BROTLI_PARAM_SIZE_HINT]: json.length,
    },
  });
  const meta = toMeta(po);
  return {
    _id: id,
    poNumber: meta.poNumber,
    poDate: meta.poDate,
    fileLabel: meta.fileLabel,
    vendorName: meta.vendorName,
    shipToCity: meta.shipToCity,
    itemCount: meta.itemCount,
    totalNet: meta.totalNet,
    createdAt: meta.createdAt,
    ...(meta.updatedAt ? { updatedAt: meta.updatedAt } : {}),
    sequence: po.sequence,
    z: new Binary(z),
    zv: 1,
  };
}

function unpackPO(doc: PODoc): PORecord {
  const { _id, z, zv: _zv, ...rest } = doc;
  void _zv;
  if (!z) return { ...(rest as unknown as PORecord), id: _id };
  const full = JSON.parse(brotliDecompressSync(Buffer.from(z.buffer)).toString("utf-8")) as Omit<PORecord, "id">;
  return { ...full, id: _id };
}

// One-time conversion of POs saved before compression; runs once per server process.
declare global {
  var _posCompressed: Promise<void> | undefined;
}
function compressLegacyPOs(): Promise<void> {
  globalThis._posCompressed ??= (async () => {
    const col = await poCollection();
    const legacy = await col.find({ z: { $exists: false } }).toArray();
    for (const doc of legacy) await col.replaceOne({ _id: doc._id }, packPO(unpackPO(doc)));
  })().catch((err) => {
    console.error("[pos] could not compress older POs", err);
    globalThis._posCompressed = undefined;
  });
  return globalThis._posCompressed;
}

async function configCollection() {
  return (await getDb()).collection<ConfigDoc>("config");
}

async function poCollection() {
  return (await getDb()).collection<PODoc>("pos");
}

/** The pos collection, after any POs saved before compression have been converted. */
async function pos() {
  await compressLegacyPOs();
  return poCollection();
}

// Vendors saved before multi-address support kept one address inline on the vendor;
// fold that into a single-entry addresses list.
function normalizeVendor(raw: Partial<Vendor> & Record<string, unknown>): Vendor {
  const s = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : "");
  const addresses: VendorAddress[] = Array.isArray(raw.addresses)
    ? raw.addresses
    : s("address") || s("city") || s("phone") || s("gstNo")
      ? [{ id: `${raw.id ?? "v"}-addr-1`, label: s("city"), address: s("address"), city: s("city"), phone: s("phone"), gstNo: s("gstNo") }]
      : [];
  return {
    id: String(raw.id ?? randomUUID()),
    shortName: s("shortName"),
    name: s("name"),
    companyName: s("companyName"),
    email: s("email"),
    vendorNo: s("vendorNo"),
    addresses,
  };
}

function withDefaults(m: Partial<Masters>): Masters {
  return {
    company: { ...EMPTY_MASTERS.company, ...(m.company ?? {}) },
    vendors: (m.vendors ?? []).map((v) => normalizeVendor(v as Vendor & Record<string, unknown>)),
    shipTos: m.shipTos ?? [],
    products: m.products ?? [],
  };
}

// ---------- Masters ----------

async function readLocalMasters(): Promise<Masters> {
  const existing = await readJsonFile<Masters | null>(LOCAL_MASTERS, null);
  if (existing) return withDefaults(existing);
  return withDefaults(await readJsonFile<Partial<Masters>>(LOCAL_SEED, EMPTY_MASTERS));
}

export async function getMasters(): Promise<Masters> {
  if (isDbConfigured) {
    try {
      const doc = await (await configCollection()).findOne({ _id: "masters" });
      if (doc) {
        const { _id, ...rest } = doc;
        void _id;
        return withDefaults(rest as Partial<Masters>);
      }
      const seed = await readLocalMasters();
      await saveMasters(seed);
      return seed;
    } catch (err) {
      console.error("[storage] MongoDB unavailable for masters; serving local data", err);
      return readLocalMasters();
    }
  }
  return readLocalMasters();
}

export async function saveMasters(masters: Masters): Promise<void> {
  const clean = withDefaults(masters);
  if (isDbConfigured) {
    await (await configCollection()).replaceOne({ _id: "masters" }, { _id: "masters", ...clean }, { upsert: true });
    return;
  }
  await writeJsonFile(LOCAL_MASTERS, clean);
}

export type SheetInfo = { fetchedAt: string; tabTitle: string; vendorCount: number; productCount: number } | null;

/** App-added masters plus the vendors/products read live from the Google Sheet. */
export async function getAllMasters(forceSheet = false): Promise<{ masters: Masters; sheet: SheetInfo }> {
  const [own, sheet] = await Promise.all([getMasters(), getSheetMasters(forceSheet)]);
  if (!sheet) return { masters: own, sheet: null };
  return {
    masters: { ...own, vendors: [...sheet.vendors, ...own.vendors], products: [...sheet.products, ...own.products] },
    sheet: { fetchedAt: sheet.fetchedAt, tabTitle: sheet.tabTitle, vendorCount: sheet.vendors.length, productCount: sheet.products.length },
  };
}

// ---------- Purchase orders ----------

function toMeta(po: PORecord): POMeta {
  return {
    id: po.id,
    poNumber: po.poNumber,
    poDate: po.poDate,
    fileLabel: po.fileLabel,
    vendorName: po.vendor.companyName || po.vendor.name,
    shipToCity: po.shipTo.city,
    itemCount: po.lines.length,
    totalNet: po.totalNet,
    createdAt: po.createdAt,
    updatedAt: po.updatedAt,
  };
}

function build(draft: PODraft, id: string, createdAt: string, updatedAt?: string): PORecord {
  const record: PORecord = {
    ...draft,
    id,
    poNumber: formatPONumber(draft.sequence, draft.poDate),
    vendorName: "",
    shipToCity: "",
    itemCount: draft.lines.length,
    totalNet: computeTotals(draft.lines).totalNet,
    createdAt,
    ...(updatedAt ? { updatedAt } : {}),
  };
  const meta = toMeta(record);
  record.vendorName = meta.vendorName;
  record.shipToCity = meta.shipToCity;
  return record;
}

async function readAllLocal(): Promise<PORecord[]> {
  let files: string[] = [];
  try {
    files = (await fs.readdir(LOCAL_POS_DIR)).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
  const all = await Promise.all(files.map((f) => readJsonFile<PORecord | null>(path.join(LOCAL_POS_DIR, f), null)));
  return all.filter((p): p is PORecord => p != null);
}

function byNewest(a: { createdAt: string }, b: { createdAt: string }) {
  return b.createdAt.localeCompare(a.createdAt);
}

export async function listPOs(): Promise<POMeta[]> {
  if (isDbConfigured) {
    const docs = await (await pos()).find({}, { projection: { z: 0, lines: 0, vendor: 0, shipTo: 0 } }).sort({ createdAt: -1 }).toArray();
    return docs.map((d) => ({
      id: d._id,
      poNumber: d.poNumber,
      poDate: d.poDate,
      fileLabel: d.fileLabel,
      vendorName: d.vendorName,
      shipToCity: d.shipToCity,
      itemCount: d.itemCount,
      totalNet: d.totalNet,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    }));
  }
  return (await readAllLocal()).sort(byNewest).map(toMeta);
}

export async function getPO(id: string): Promise<PORecord | null> {
  if (isDbConfigured) {
    const doc = await (await pos()).findOne({ _id: id });
    return doc ? unpackPO(doc) : null;
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return readJsonFile<PORecord | null>(path.join(LOCAL_POS_DIR, `${id}.json`), null);
}

async function writePO(po: PORecord): Promise<void> {
  if (isDbConfigured) {
    await (await pos()).replaceOne({ _id: po.id }, packPO(po), { upsert: true });
    return;
  }
  await writeJsonFile(path.join(LOCAL_POS_DIR, `${po.id}.json`), po);
}

export class DuplicatePONumberError extends Error {
  constructor(public poNumber: string, public nextSequence: number) {
    super(`${poNumber} is already used`);
  }
}

async function assertNumberFree(draft: PODraft, excludeId?: string) {
  const key = periodKey(draft.poDate);
  const taken = ((await sequencesInUse())[key] ?? []).some((p) => p.id !== excludeId && p.sequence === draft.sequence);
  if (taken) {
    throw new DuplicatePONumberError(formatPONumber(draft.sequence, draft.poDate), await nextSequence(draft.poDate, excludeId));
  }
}

export async function createPO(draft: PODraft): Promise<POMeta> {
  await assertNumberFree(draft);
  const po = build(draft, randomUUID(), new Date().toISOString());
  await writePO(po);
  return toMeta(po);
}

export async function updatePO(id: string, draft: PODraft): Promise<POMeta | null> {
  const existing = await getPO(id);
  if (!existing) return null;
  await assertNumberFree(draft, id);
  const po = build(draft, id, existing.createdAt, new Date().toISOString());
  await writePO(po);
  return toMeta(po);
}

export async function deletePO(id: string): Promise<void> {
  if (isDbConfigured) {
    await (await pos()).deleteOne({ _id: id });
    return;
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await fs.rm(path.join(LOCAL_POS_DIR, `${id}.json`), { force: true });
}

/** Adds a vendor typed into a PO as "New vendor" to the masters, so it can be picked next time. */
export async function addVendor(input: Omit<Vendor, "id">): Promise<Vendor> {
  const masters = await getMasters();
  const vendor = normalizeVendor({ ...input, id: randomUUID() });
  vendor.addresses = vendor.addresses.map((a) => ({ ...a, id: a.id || randomUUID() }));
  masters.vendors.push(vendor);
  await saveMasters(masters);
  return vendor;
}

/** Next running number for the PO date's month (numbering restarts every month). */
export async function nextSequence(isoDate: string, excludeId?: string): Promise<number> {
  const key = periodKey(isoDate);
  const pos = await listPOs();
  let max = 0;
  for (const p of pos) {
    if (p.id === excludeId) continue;
    const m = p.poNumber.match(/^PO\/(\d+)\/(.+)$/);
    if (m && m[2] === key) max = Math.max(max, Number(m[1]));
  }
  return max + 1;
}

export async function sequencesInUse(): Promise<Record<string, { id: string; sequence: number }[]>> {
  const out: Record<string, { id: string; sequence: number }[]> = {};
  for (const p of await listPOs()) {
    const m = p.poNumber.match(/^PO\/(\d+)\/(.+)$/);
    if (!m) continue;
    (out[m[2]] ??= []).push({ id: p.id, sequence: Number(m[1]) });
  }
  return out;
}
