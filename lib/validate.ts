import type { Masters, PODraft, POLine, Product, Vendor } from "./types";
import type { SheetEdit } from "./sheetMasters";

const str = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Coerces an incoming PO body into a well-formed draft, or returns an error message. */
export function parseDraft(body: unknown): PODraft | string {
  if (!body || typeof body !== "object") return "Invalid body";
  const b = body as Record<string, unknown>;
  const poDate = str(b.poDate, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(poDate)) return "PO date is required";
  const sequence = Math.floor(num(b.sequence));
  if (sequence < 1 || sequence > 999) return "PO number must be between 1 and 999";
  if (!Array.isArray(b.lines) || b.lines.length === 0) return "Add at least one line item";

  const lines: POLine[] = (b.lines as unknown[]).slice(0, 200).map((raw, i) => {
    const l = (raw ?? {}) as Record<string, unknown>;
    return {
      key: str(l.key, 40) || `line-${i}`,
      productId: typeof l.productId === "string" && l.productId ? l.productId.slice(0, 120) : null,
      description: str(l.description, 300),
      quantity: Math.max(0, num(l.quantity)),
      unitPrice: Math.max(0, num(l.unitPrice)),
      gstPercent: Math.max(0, Math.min(100, num(l.gstPercent))),
    };
  });
  if (lines.some((l) => !l.description.trim())) return "Every line item needs a description";

  const v = (b.vendor ?? {}) as Record<string, unknown>;
  const s = (b.shipTo ?? {}) as Record<string, unknown>;
  return {
    sequence,
    poDate,
    fileLabel: str(b.fileLabel, 120),
    headerName: str(b.headerName, 200),
    buyer: str(b.buyer, 120),
    vendorId: typeof b.vendorId === "string" ? b.vendorId : null,
    vendorAddressId: typeof b.vendorAddressId === "string" ? b.vendorAddressId : null,
    vendorNo: str(b.vendorNo, 40),
    vendor: {
      name: str(v.name),
      companyName: str(v.companyName),
      address: str(v.address, 1000),
      city: str(v.city),
      phone: str(v.phone),
      email: str(v.email),
      gstNo: str(v.gstNo, 40),
    },
    shipTo: {
      companyName: str(s.companyName),
      address: str(s.address, 1000),
      city: str(s.city),
      phone: str(s.phone),
      gstNo: str(s.gstNo, 40),
    },
    deliverTo: str(b.deliverTo, 200),
    paymentTerms: str(b.paymentTerms, 80),
    shipVia: str(b.shipVia, 80),
    qtyUnit: str(b.qtyUnit, 20),
    lines,
  };
}

function parseAddress(a: Record<string, unknown>) {
  return {
    id: str(a.id, 60) || Math.random().toString(36).slice(2, 12),
    label: str(a.label, 120),
    address: str(a.address, 1000),
    city: str(a.city),
    phone: str(a.phone),
    gstNo: str(a.gstNo, 40),
  };
}

export function parseVendor(v: Record<string, unknown>): Vendor {
  return {
    id: str(v.id, 120) || Math.random().toString(36).slice(2, 12),
    shortName: str(v.shortName, 120),
    name: str(v.name),
    companyName: str(v.companyName),
    email: str(v.email),
    vendorNo: str(v.vendorNo, 40),
    contactPerson: str(v.contactPerson, 120),
    addresses: (Array.isArray(v.addresses) ? (v.addresses as Record<string, unknown>[]) : []).slice(0, 50).map(parseAddress),
  };
}

export function parseMasters(body: unknown): Masters | string {
  if (!body || typeof body !== "object") return "Invalid body";
  const b = body as Record<string, unknown>;
  const list = (x: unknown) => (Array.isArray(x) ? (x as Record<string, unknown>[]) : []);
  const c = (b.company ?? {}) as Record<string, unknown>;
  const id = (x: unknown) => str(x, 60) || Math.random().toString(36).slice(2, 12);
  return {
    company: {
      headerName: str(c.headerName, 200),
      buyer: str(c.buyer, 120),
      defaultDeliverTo: str(c.defaultDeliverTo, 200),
      defaultPaymentTerms: str(c.defaultPaymentTerms, 80),
      defaultShipVia: str(c.defaultShipVia, 80),
      defaultQtyUnit: str(c.defaultQtyUnit, 20),
    },
    // Sheet-sourced vendors/products are read live from Google Sheets; never store them.
    vendors: list(b.vendors).filter((v) => v.source !== "sheet").map(parseVendor),
    shipTos: list(b.shipTos).map((s) => ({
      id: id(s.id),
      label: str(s.label, 120),
      companyName: str(s.companyName),
      address: str(s.address, 1000),
      city: str(s.city),
      phone: str(s.phone),
      gstNo: str(s.gstNo, 40),
    })),
    products: list(b.products)
      .filter((p) => p.source !== "sheet")
      .map(parseProduct),
  };
}

export function parseProduct(p: Record<string, unknown>): Product {
  return {
    id: str(p.id, 120) || Math.random().toString(36).slice(2, 12),
    description: str(p.description, 300),
    unitPrice: Math.max(0, num(p.unitPrice)),
    gstPercent: Math.max(0, Math.min(100, num(p.gstPercent))),
    vendorId: typeof p.vendorId === "string" && p.vendorId ? p.vendorId.slice(0, 120) : null,
    category: str(p.category, 80),
  };
}

/** Edits to sheet vendors/products sent from the Vendors & Products page: [{ before, after }]. */
export function parseSheetEdits(raw: unknown): { vendors: SheetEdit<Vendor>[]; products: SheetEdit<Product>[] } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const pairs = (x: unknown) =>
    (Array.isArray(x) ? (x as Record<string, unknown>[]) : [])
      .slice(0, 500)
      .filter((e) => e && typeof e.before === "object" && typeof e.after === "object" && e.before && e.after);
  return {
    vendors: pairs(r.vendors)
      .map((e) => ({ before: parseVendor(e.before as Record<string, unknown>), after: parseVendor(e.after as Record<string, unknown>) }))
      .filter((e) => e.before.id.startsWith("sheet-") && e.before.id === e.after.id),
    products: pairs(r.products)
      .map((e) => ({ before: parseProduct(e.before as Record<string, unknown>), after: parseProduct(e.after as Record<string, unknown>) }))
      .filter((e) => e.before.id.startsWith("sheet-") && e.before.id === e.after.id),
  };
}
