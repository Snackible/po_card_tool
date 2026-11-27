import type { POLine, PODraft, Product } from "./types";

/** New PO lines start at quantity 1 and, when nothing else is known, 5% GST. */
export const DEFAULT_QTY = 1;
export const DEFAULT_GST = 5;
/** Indian GST slabs; the GST field's +/- steps through these. */
export const GST_SLABS = [0, 5, 12, 18, 28];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(isoDate: string): { y: number; m: number; d: number } {
  const [y, m, d] = isoDate.split("-").map(Number);
  return { y, m, d };
}

/** Indian financial year (April–March), e.g. 2026-11-27 -> "26-27". */
export function financialYear(isoDate: string): string {
  const { y, m } = parts(isoDate);
  const start = m >= 4 ? y : y - 1;
  return `${String(start % 100).padStart(2, "0")}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export function monthAbbr(isoDate: string): string {
  return MONTHS[parts(isoDate).m - 1] ?? "";
}

/** POs are numbered per month within a financial year: "PO/07/Nov/26-27". */
export function periodKey(isoDate: string): string {
  return `${monthAbbr(isoDate)}/${financialYear(isoDate)}`;
}

export function formatPONumber(sequence: number, isoDate: string): string {
  return `PO/${String(sequence).padStart(2, "0")}/${periodKey(isoDate)}`;
}

/** "Eniluap - PO07Nov26-27.pdf" */
export function poFileName(label: string, sequence: number, isoDate: string): string {
  const code = `PO${String(sequence).padStart(2, "0")}${monthAbbr(isoDate)}${financialYear(isoDate)}`;
  const clean = label.replace(/[\\/:*?"<>|]+/g, " ").trim();
  return `${clean ? `${clean} - ` : ""}${code}.pdf`;
}

/** "27-Nov-2026" */
export function longDate(isoDate: string): string {
  const { y, d } = parts(isoDate);
  return `${String(d).padStart(2, "0")}-${monthAbbr(isoDate)}-${y}`;
}

/** "27-Nov-26" */
export function shortDate(isoDate: string): string {
  const { y, d } = parts(isoDate);
  return `${String(d).padStart(2, "0")}-${monthAbbr(isoDate)}-${String(y % 100).padStart(2, "0")}`;
}

export function todayIST(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "103,250.00" — the sample PO uses western grouping, not lakh grouping. */
export function formatMoney(n: number): string {
  return money.format(n);
}

/** Round-off is shown without padding: "-0.5", "0.25", "0". */
export function formatRoundOff(n: number): string {
  return String(Number(n.toFixed(2)));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function lineAmount(line: POLine): number {
  return round2(line.quantity * line.unitPrice);
}

export function lineGst(line: POLine): number {
  return round2((lineAmount(line) * line.gstPercent) / 100);
}

export type POTotals = { subtotal: number; gst: number; roundOff: number; totalNet: number };

// Total is rounded to the nearest rupee with halves going down (108,412.50 -> 108,412,
// round off -0.5), which is what the sample PO does.
export function computeTotals(lines: POLine[]): POTotals {
  const subtotal = round2(lines.reduce((s, l) => s + lineAmount(l), 0));
  const gst = round2(lines.reduce((s, l) => s + lineGst(l), 0));
  const gross = round2(subtotal + gst);
  const totalNet = Math.ceil(gross - 0.5) || 0; // `|| 0` turns -0 into 0
  return { subtotal, gst, roundOff: round2(totalNet - gross), totalNet };
}

export function newLineKey(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function draftPONumber(draft: Pick<PODraft, "sequence" | "poDate">): string {
  return formatPONumber(draft.sequence, draft.poDate);
}

/** Most common GST % among a vendor's products (the default for its typed-in lines), else 5%. */
export function vendorDefaultGst(products: Product[], vendorId: string | null): number {
  const counts = new Map<number, number>();
  for (const p of products) if (vendorId && p.vendorId === vendorId) counts.set(p.gstPercent, (counts.get(p.gstPercent) ?? 0) + 1);
  let best = DEFAULT_GST;
  let n = 0;
  for (const [g, c] of counts) if (c > n) [best, n] = [g, c];
  return best;
}
