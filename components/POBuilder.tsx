"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Masters, PODraft, POLine, PORecord, Product, ShipToBlock, Vendor, VendorBlock } from "@/lib/types";
import {
  computeTotals,
  DEFAULT_QTY,
  GST_SLABS,
  financialYear,
  formatMoney,
  formatPONumber,
  formatRoundOff,
  lineAmount,
  monthAbbr,
  newLineKey,
  poFileName,
  todayIST,
  vendorDefaultGst,
} from "@/lib/po";
import { downloadPdf } from "@/lib/pdf";
import POPreview, { PAGE_H, PAGE_W } from "./POPreview";
import { Field, NumberInput, Panel, Select, TextArea, TextInput, inputCls } from "./fields";
import VendorPicker from "./VendorPicker";
import ProductPicker from "./ProductPicker";

const EMPTY_VENDOR: VendorBlock = { name: "", companyName: "", address: "", city: "", phone: "", email: "", gstNo: "" };
const EMPTY_SHIPTO: ShipToBlock = { companyName: "", address: "", city: "", phone: "", gstNo: "" };

type VendorFields = Pick<PODraft, "vendorId" | "vendorAddressId" | "vendor" | "vendorNo" | "fileLabel">;

/** Fills the PO's vendor fields from a saved vendor and one of its addresses (first if not given). */
function vendorFields(vendors: Vendor[], id: string | null, addressId?: string | null): VendorFields {
  const v = vendors.find((x) => x.id === id);
  if (!v) return { vendorId: null, vendorAddressId: null, vendor: EMPTY_VENDOR, vendorNo: "", fileLabel: "" };
  const a = v.addresses.find((x) => x.id === addressId) ?? v.addresses[0];
  return {
    vendorId: v.id,
    vendorAddressId: a?.id ?? null,
    vendor: {
      name: v.name,
      companyName: v.companyName,
      email: v.email,
      address: a?.address ?? "",
      city: a?.city ?? "",
      phone: a?.phone ?? "",
      gstNo: a?.gstNo ?? "",
    },
    vendorNo: v.vendorNo,
    fileLabel: v.shortName || v.name,
  };
}

function shipToBlock(masters: Masters, id: string): ShipToBlock {
  const s = masters.shipTos.find((x) => x.id === id);
  if (!s) return EMPTY_SHIPTO;
  const { companyName, address, city, phone, gstNo } = s;
  return { companyName, address, city, phone, gstNo };
}

const normName = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * When the vendor changes, lines that came from the previous vendor's products are re-priced
 * from the new vendor's product of the same name, or dropped if it doesn't supply it. Typed-in
 * lines and general (vendor-less) products are kept as they are.
 */
function linesForVendor(lines: POLine[], products: Product[], oldVendorId: string | null, newVendorId: string | null) {
  if (!oldVendorId || oldVendorId === newVendorId) return { lines, removed: [] as POLine[], repriced: 0 };
  const byId = new Map(products.map((p) => [p.id, p]));
  const oldNames = new Map(products.filter((p) => p.vendorId === oldVendorId).map((p) => [normName(p.description), p]));
  const newByName = new Map(products.filter((p) => newVendorId && p.vendorId === newVendorId).map((p) => [normName(p.description), p]));
  const kept: POLine[] = [];
  const removed: POLine[] = [];
  let repriced = 0;
  for (const line of lines) {
    const source = line.productId ? byId.get(line.productId) : oldNames.get(normName(line.description));
    if (!source || source.vendorId !== oldVendorId) {
      kept.push(line);
      continue;
    }
    const match = newByName.get(normName(line.description));
    if (match) {
      kept.push({ ...line, productId: match.id, unitPrice: match.unitPrice, gstPercent: match.gstPercent });
      repriced++;
    } else {
      removed.push(line);
    }
  }
  return { lines: kept, removed, repriced };
}

function freshDraft(masters: Masters, sequence: number): PODraft {
  const c = masters.company;
  return {
    sequence,
    poDate: todayIST(),
    headerName: c.headerName,
    buyer: c.buyer,
    deliverTo: c.defaultDeliverTo,
    paymentTerms: c.defaultPaymentTerms,
    shipVia: c.defaultShipVia,
    qtyUnit: c.defaultQtyUnit || "KGS",
    // No vendor preselected: there are dozens, so the user picks one each time.
    ...vendorFields(masters.vendors, null),
    shipTo: shipToBlock(masters, masters.shipTos[0]?.id ?? ""),
    lines: [],
  };
}

function fromRecord(po: PORecord): PODraft {
  const { sequence, poDate, fileLabel, headerName, buyer, vendorId, vendorNo, vendor, shipTo, deliverTo, paymentTerms, shipVia, qtyUnit, lines } = po;
  const vendorAddressId = po.vendorAddressId ?? null;
  return { sequence, poDate, fileLabel, headerName, buyer, vendorId, vendorAddressId, vendorNo, vendor, shipTo, deliverTo, paymentTerms, shipVia, qtyUnit, lines };
}

/** Scales the fixed-size A4 sheet down to whatever width the preview column has. */
function useFitScale(ref: React.RefObject<HTMLDivElement | null>) {
  const [scale, setScale] = useState(0.6);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setScale(Math.min(1, entry.contentRect.width / PAGE_W)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return scale;
}

type Status = { kind: "idle" } | { kind: "busy"; label: string } | { kind: "ok"; label: string } | { kind: "error"; label: string };

export default function POBuilder({
  masters,
  initialPO,
  editId: initialEditId,
  suggestedSequence,
}: {
  masters: Masters;
  initialPO: PORecord | null;
  editId: string | null;
  suggestedSequence: number;
}) {
  // Becomes the new PO's id after its first save; the form stays mounted (no navigation),
  // so the sheet is still there to rasterise for "Save & download".
  const [editId, setEditId] = useState(initialEditId);
  const [draft, setDraft] = useState<PODraft>(() => {
    if (!initialPO) return freshDraft(masters, suggestedSequence);
    const base = fromRecord(initialPO);
    // "Duplicate" keeps everything but takes today's date and the next free number.
    return initialEditId ? base : { ...base, poDate: todayIST(), sequence: suggestedSequence };
  });
  const [sequenceTouched, setSequenceTouched] = useState(Boolean(editId));
  // Bumped to force a fresh "next free number" lookup (e.g. after starting a new PO).
  const [numberCheck, setNumberCheck] = useState(0);
  const [shipToId, setShipToId] = useState(() => {
    const match = masters.shipTos.find((s) => s.companyName === draft.shipTo.companyName && s.address === draft.shipTo.address);
    return match?.id ?? "";
  });
  const [showVendorDetails, setShowVendorDetails] = useState(false);
  // Vendors typed in as "New vendor" are added here after saving, so the picker lists them.
  const [vendors, setVendors] = useState<Vendor[]>(masters.vendors);
  const [saveNewVendor, setSaveNewVendor] = useState(true);
  // True once "New vendor" is chosen (or when editing a PO whose vendor was typed in by hand).
  const [switchNote, setSwitchNote] = useState<{ text: string; restore: PODraft; restoreNew: boolean } | null>(null);
  const [newVendorMode, setNewVendorMode] = useState(() => Boolean(initialPO && !initialPO.vendorId));
  const [showShipDetails, setShowShipDetails] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [dirty, setDirty] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const scale = useFitScale(previewBoxRef);
  const [sheetH, setSheetH] = useState(PAGE_H);
  const [previewOpen, setPreviewOpen] = useState(false);

  useLayoutEffect(() => {
    if (sheetRef.current) setSheetH(sheetRef.current.offsetHeight);
  }, [draft]);

  // Keep the PO number in step with the chosen month unless it was typed in by hand.
  const period = `${monthAbbr(draft.poDate)}/${financialYear(draft.poDate)}`;
  useEffect(() => {
    if (sequenceTouched) return;
    let cancelled = false;
    const q = new URLSearchParams({ date: draft.poDate, ...(editId ? { exclude: editId } : {}) });
    fetch(`/api/pos/next?${q}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { sequence: number } | null) => {
        if (!cancelled && d) setDraft((p) => ({ ...p, sequence: d.sequence }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, sequenceTouched, editId, numberCheck]);

  function update(patch: Partial<PODraft>) {
    setDraft((p) => ({ ...p, ...patch }));
    setDirty(true);
    if (status.kind !== "busy") setStatus({ kind: "idle" });
    // Any later edit means the vendor-switch Undo would throw that edit away, so retire it.
    if (switchNote && !("vendorId" in patch)) setSwitchNote(null);
  }
  const setVendor = (patch: Partial<VendorBlock>) => update({ vendor: { ...draft.vendor, ...patch } });
  const setShipTo = (patch: Partial<ShipToBlock>) => update({ shipTo: { ...draft.shipTo, ...patch } });
  const setLine = (key: string, patch: Partial<POLine>) =>
    update({ lines: draft.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) });

  function addProduct(p: Product) {
    update({
      lines: [
        ...draft.lines,
        { key: newLineKey(), productId: p.id, description: p.description, quantity: DEFAULT_QTY, unitPrice: p.unitPrice, gstPercent: p.gstPercent },
      ],
    });
  }

  function changeVendor(id: string | null) {
    setNewVendorMode(id === null);
    const before = draft;
    const result = linesForVendor(draft.lines, masters.products, draft.vendorId, id);
    update({ ...vendorFields(vendors, id), lines: result.lines });
    if (result.removed.length || result.repriced) {
      const oldName = vendors.find((v) => v.id === before.vendorId);
      const parts = [
        result.removed.length &&
          `Removed ${result.removed.length} item${result.removed.length === 1 ? "" : "s"} ${id ? "this vendor doesn't supply" : `from ${oldName?.companyName || oldName?.name || "the previous vendor"}`}`,
        result.repriced && `updated ${result.repriced} price${result.repriced === 1 ? "" : "s"}`,
      ].filter(Boolean) as string[];
      const text = parts.join(", ");
      setSwitchNote({ text: text.charAt(0).toUpperCase() + text.slice(1) + ".", restore: before, restoreNew: newVendorMode });
    } else {
      setSwitchNote(null);
    }
  }

  function undoVendorSwitch() {
    if (!switchNote) return;
    setDraft(switchNote.restore);
    setNewVendorMode(switchNote.restoreNew);
    setSwitchNote(null);
    setDirty(true);
  }
  // The chosen vendor's own products (general products only when it has none of its own).
  const vendorProducts = (() => {
    const own = masters.products.filter((p) => draft.vendorId && p.vendorId === draft.vendorId);
    return own.length ? own : masters.products.filter((p) => !p.vendorId);
  })();
  function addAllProducts() {
    const have = new Set(draft.lines.map((l) => l.description));
    const extra = vendorProducts
      .filter((p) => !have.has(p.description))
      .map((p) => ({ key: newLineKey(), productId: p.id, description: p.description, quantity: DEFAULT_QTY, unitPrice: p.unitPrice, gstPercent: p.gstPercent }));
    update({ lines: [...draft.lines, ...extra] });
  }
  function addBlankLine() {
    update({ lines: [...draft.lines, { key: newLineKey(), description: "", quantity: DEFAULT_QTY, unitPrice: 0, gstPercent: vendorDefaultGst(masters.products, draft.vendorId) }] });
  }
  function moveLine(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= draft.lines.length) return;
    const lines = [...draft.lines];
    [lines[i], lines[j]] = [lines[j], lines[i]];
    update({ lines });
  }

  const currentVendor = vendors.find((v) => v.id === draft.vendorId) ?? null;
  const totals = computeTotals(draft.lines);
  const poNumber = formatPONumber(draft.sequence, draft.poDate);
  const filename = poFileName(draft.fileLabel, draft.sequence, draft.poDate);
  const problems = [
    draft.lines.length === 0 && "Add at least one line item.",
    draft.lines.some((l) => !l.description.trim()) && "Every line item needs a description.",
    !draft.vendor.name.trim() && !draft.vendor.companyName.trim() && "Choose or fill in a vendor.",
  ].filter(Boolean) as string[];

  // Clears the form for the next PO without a page load; the number is looked up again so it
  // always continues from the latest saved PO.
  function startNew() {
    const fresh = freshDraft({ ...masters, vendors }, draft.sequence);
    setDraft({ ...fresh, poDate: draft.poDate });
    setShipToId(masters.shipTos[0]?.id ?? "");
    setEditId(null);
    setNewVendorMode(false);
    setSwitchNote(null);
    setSequenceTouched(false);
    setNumberCheck((n) => n + 1);
    setDirty(false);
    setStatus({ kind: "idle" });
    window.history.replaceState(null, "", "/");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function save(): Promise<string | null> {
    setStatus({ kind: "busy", label: "Saving…" });
    try {
      let body = draft;
      if (!draft.vendorId && saveNewVendor) {
        const v = draft.vendor;
        const vres = await fetch("/api/vendors", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: v.name,
            companyName: v.companyName,
            email: v.email,
            shortName: draft.fileLabel,
            vendorNo: draft.vendorNo,
            addresses: [{ label: v.city, address: v.address, city: v.city, phone: v.phone, gstNo: v.gstNo }],
          }),
        });
        const created = await vres.json();
        if (!vres.ok) throw new Error(created.error ?? "Could not add the vendor");
        setVendors((list) => [...list, created as Vendor]);
        body = { ...draft, vendorId: created.id, vendorAddressId: created.addresses[0]?.id ?? null };
        setDraft((p) => ({ ...p, vendorId: body.vendorId, vendorAddressId: body.vendorAddressId }));
      }
      const res = await fetch(editId ? `/api/pos/${editId}` : "/api/pos", {
        method: editId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.status === 409 && typeof data.nextSequence === "number") {
        // Someone saved this number first — move to the next free one and ask to save again.
        setDraft((p) => ({ ...p, sequence: data.nextSequence }));
        setSequenceTouched(false);
        setStatus({
          kind: "error",
          label: `${poNumber} is already used — changed to ${formatPONumber(data.nextSequence, draft.poDate)}. Save again.`,
        });
        return null;
      }
      if (!res.ok) throw new Error(data.error ?? "Could not save");
      setDirty(false);
      setStatus({ kind: "ok", label: editId ? `${poNumber} updated` : `${poNumber} saved` });
      if (!editId) {
        setEditId(data.id);
        setSequenceTouched(true);
        window.history.replaceState(null, "", `/?edit=${data.id}`);
      }
      return data.id as string;
    } catch (e) {
      setStatus({ kind: "error", label: e instanceof Error ? e.message : "Could not save" });
      return null;
    }
  }

  async function download(alsoSave: boolean) {
    if (alsoSave && (dirty || !editId)) {
      const id = await save();
      if (!id) return;
    }
    if (!sheetRef.current) return;
    setStatus({ kind: "busy", label: "Preparing PDF…" });
    try {
      await downloadPdf(sheetRef.current, filename);
      setStatus({ kind: "ok", label: `Downloaded ${filename}` });
    } catch {
      setStatus({ kind: "error", label: "PDF download failed — try again" });
    }
  }

  const busy = status.kind === "busy";

  const downloadButton = (size: string) => (
    <button
      type="button"
      onClick={() => download(true)}
      disabled={busy || problems.length > 0}
      className={`${size} shrink-0 rounded-full bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] shadow-[0_8px_20px_-8px_var(--accent-shadow)] hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50`}
    >
      {editId && !dirty ? "Download PDF" : (
        <>
          <span className="sm:hidden">Save &amp; PDF</span>
          <span className="hidden sm:inline">Save &amp; download PDF</span>
        </>
      )}
    </button>
  );
  const saveButton = (size: string) => (
    <button
      type="button"
      onClick={() => save()}
      disabled={busy || problems.length > 0 || (Boolean(editId) && !dirty)}
      className={`${size} shrink-0 rounded-full border border-[var(--input-border)] text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--input-bg)] disabled:cursor-not-allowed disabled:opacity-50`}
    >
      {editId ? (
        <>
          <span className="sm:hidden">Save</span>
          <span className="hidden sm:inline">Save changes</span>
        </>
      ) : (
        <>
          <span className="sm:hidden">Save</span>
          <span className="hidden sm:inline">Save only</span>
        </>
      )}
    </button>
  );
  const statusLine = (
    <span
      role="status"
      className={`text-xs ${
        status.kind === "error" ? "text-[var(--danger)]" : status.kind === "ok" ? "text-[var(--accent)]" : "text-[var(--text-muted)]"
      }`}
    >
      {status.kind !== "idle" ? status.label : problems[0] ?? (dirty && editId ? "Unsaved changes" : filename)}
    </span>
  );

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)]">
            <span
              aria-hidden
              className={`h-1.5 w-1.5 rounded-full ${editId && !dirty ? "bg-[#4f9a5f]" : dirty ? "bg-[var(--accent)]" : "bg-[var(--text-faint)]"}`}
            />
            {editId ? (dirty ? "Saved PO · unsaved changes" : "Saved PO") : "New purchase order · draft"}
          </span>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-4xl">
            <span className="tabular-nums">{poNumber}</span>
          </h1>
          {(draft.vendor.companyName || draft.vendor.name) && (
            <p className="mt-0.5 text-sm text-[var(--text-muted)]">
              to <span className="font-medium text-[var(--text-secondary)]">{draft.vendor.companyName || draft.vendor.name}</span>
            </p>
          )}
        </div>
        {editId && (
          <button
            type="button"
            onClick={startNew}
            className="rounded-full border border-[var(--input-border)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--panel-bg)]"
          >
            + Start a new PO
          </button>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        {/* ---------- Form ---------- */}
        <div className="min-w-0 space-y-3.5">
          <Panel title="PO details" step={1}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="PO date">
                <TextInput type="date" value={draft.poDate} onChange={(v) => v && update({ poDate: v })} />
              </Field>
              <Field label="PO number">
                <div className="flex items-center gap-1">
                  <span className="hidden shrink-0 text-sm text-[var(--text-muted)] sm:inline">PO/</span>
                  <div className="w-[4.75rem] shrink-0 sm:w-[5.75rem]">
                    <NumberInput
                      value={draft.sequence}
                      min={1}
                      max={999}
                      onChange={(n) => {
                        setSequenceTouched(true);
                        update({ sequence: Math.max(1, Math.floor(n)) });
                      }}
                      aria-label="PO running number"
                    />
                  </div>
                  <span className="min-w-0 shrink-0 text-sm whitespace-nowrap text-[var(--text-muted)]">/{period}</span>
                </div>
              </Field>
              <Field label="Buyer">
                <TextInput value={draft.buyer} onChange={(v) => update({ buyer: v })} />
              </Field>
              <Field label="Payment terms">
                <TextInput value={draft.paymentTerms} onChange={(v) => update({ paymentTerms: v })} placeholder="45 day" />
              </Field>
              <Field label="Ship via">
                <TextInput value={draft.shipVia} onChange={(v) => update({ shipVia: v })} />
              </Field>
              <Field label="Quantity unit">
                <TextInput value={draft.qtyUnit} onChange={(v) => update({ qtyUnit: v })} placeholder="KGS" />
              </Field>
            </div>
            {sequenceTouched && !editId && (
              <button
                type="button"
                onClick={() => setSequenceTouched(false)}
                className="mt-2 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Use next free number
              </button>
            )}
          </Panel>

          <Panel
            step={2}
            title="Vendor"
            action={
              <button
                type="button"
                onClick={() => setShowVendorDetails((s) => !s)}
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                {showVendorDetails ? "Hide details" : "Edit details"}
              </button>
            }
          >
            <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.6fr)]">
              <div className="col-span-2 min-w-0 text-[11px] font-medium text-[var(--text-muted)] sm:col-span-1">
                <span className="mb-1 block">Vendor</span>
                <VendorPicker
                  vendors={vendors}
                  value={draft.vendorId}
                  isNew={newVendorMode}
                  onChange={changeVendor}
                />
              </div>
              <Field label="File name label">
                <TextInput value={draft.fileLabel} onChange={(v) => update({ fileLabel: v })} />
              </Field>
              <Field label="Vendor no.">
                <TextInput value={draft.vendorNo} onChange={(v) => update({ vendorNo: v })} />
              </Field>
            </div>
            {currentVendor && currentVendor.addresses.length > 1 && (
              <div className="mt-3">
                <span className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">Vendor address</span>
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Vendor address">
                  {currentVendor.addresses.map((a) => {
                    const on = a.id === draft.vendorAddressId;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => update(vendorFields(vendors, currentVendor.id, a.id))}
                        className={`rounded-xl border px-3 py-2 text-left ${
                          on
                            ? "border-[var(--accent)] bg-[var(--accent-soft-bg)]"
                            : "border-[var(--input-border)] hover:border-[var(--text-faint)]"
                        }`}
                      >
                        <span className={`block truncate text-sm font-medium ${on ? "text-[var(--accent-soft-fg)]" : "text-[var(--text-primary)]"}`}>
                          {a.label || a.city || "Address"}
                        </span>
                        <span className="block truncate text-[11px] text-[var(--text-muted)]">
                          {[a.address.split("\n")[0], a.gstNo].filter(Boolean).join(" · ")}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {(draft.vendorId ? showVendorDetails : newVendorMode) && (
              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--panel-border)] pt-3">
                <Field label="Name">
                  <TextInput value={draft.vendor.name} onChange={(v) => setVendor({ name: v })} />
                </Field>
                <Field label="Company name">
                  <TextInput value={draft.vendor.companyName} onChange={(v) => setVendor({ companyName: v })} />
                </Field>
                <Field label="Street address" className="col-span-2">
                  <TextArea value={draft.vendor.address} onChange={(v) => setVendor({ address: v })} />
                </Field>
                <Field label="City">
                  <TextInput value={draft.vendor.city} onChange={(v) => setVendor({ city: v })} />
                </Field>
                <Field label="Phone">
                  <TextInput value={draft.vendor.phone} onChange={(v) => setVendor({ phone: v })} />
                </Field>
                <Field label="Email">
                  <TextInput type="email" value={draft.vendor.email} onChange={(v) => setVendor({ email: v })} />
                </Field>
                <Field label="GST no.">
                  <TextInput value={draft.vendor.gstNo} onChange={(v) => setVendor({ gstNo: v })} />
                </Field>
                {draft.vendorId ? (
                  <p className="col-span-2 text-[11px] text-[var(--text-muted)]">
                    Changes here apply to this PO only. To change the saved vendor, use Vendors &amp; Products.
                  </p>
                ) : (
                  <label className="col-span-2 flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={saveNewVendor}
                      onChange={(e) => setSaveNewVendor(e.target.checked)}
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    Add this vendor to the Google Sheet when the PO is saved
                  </label>
                )}
              </div>
            )}
          </Panel>

          <Panel
            step={3}
            title="Ship to & deliver to"
            action={
              <button
                type="button"
                onClick={() => setShowShipDetails((s) => !s)}
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                {showShipDetails ? "Hide details" : "Edit details"}
              </button>
            }
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Ship to">
                <Select
                  value={shipToId}
                  onChange={(id) => {
                    setShipToId(id);
                    if (id) update({ shipTo: shipToBlock(masters, id) });
                  }}
                >
                  <option value="">— New address —</option>
                  {masters.shipTos.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label || s.city || s.companyName}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Deliver to (name)">
                <TextInput value={draft.deliverTo} onChange={(v) => update({ deliverTo: v })} />
              </Field>
            </div>
            {(showShipDetails || !shipToId) && (
              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--panel-border)] pt-3">
                <Field label="Company name" className="col-span-2">
                  <TextInput value={draft.shipTo.companyName} onChange={(v) => setShipTo({ companyName: v })} />
                </Field>
                <Field label="Street address" className="col-span-2">
                  <TextArea value={draft.shipTo.address} onChange={(v) => setShipTo({ address: v })} rows={4} />
                </Field>
                <Field label="City">
                  <TextInput value={draft.shipTo.city} onChange={(v) => setShipTo({ city: v })} />
                </Field>
                <Field label="Phone">
                  <TextInput value={draft.shipTo.phone} onChange={(v) => setShipTo({ phone: v })} />
                </Field>
                <Field label="GST no.">
                  <TextInput value={draft.shipTo.gstNo} onChange={(v) => setShipTo({ gstNo: v })} />
                </Field>
              </div>
            )}
          </Panel>

          <Panel
            step={4}
            title={`Items${draft.lines.length ? ` · ${draft.lines.length}` : ""}`}
            action={
              vendorProducts.length > 1 && (
                <button type="button" onClick={addAllProducts} className="text-xs font-medium text-[var(--accent)] hover:underline">
                  Add all {vendorProducts.length} from this vendor
                </button>
              )
            }
          >
            {switchNote && (
              <div role="status" className="mb-2.5 flex items-center gap-3 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft-bg)] px-3 py-2 text-xs text-[var(--accent-soft-fg)]">
                <span className="min-w-0 flex-1">{switchNote.text}</span>
                <button type="button" onClick={undoVendorSwitch} className="shrink-0 font-semibold underline underline-offset-2">
                  Undo
                </button>
                <button type="button" onClick={() => setSwitchNote(null)} aria-label="Dismiss" className="shrink-0 opacity-60 hover:opacity-100">
                  ✕
                </button>
              </div>
            )}
            {draft.lines.length === 0 && (
              <div className="mb-2.5 flex items-center gap-3 rounded-xl border border-dashed border-[var(--input-border)] px-3 py-3">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 text-[var(--text-faint)]">
                  <path d="M4 7h16M4 12h10M4 17h7" />
                  <path d="M18 14v6M15 17h6" />
                </svg>
                <p className="min-w-0 flex-1 text-xs text-[var(--text-muted)]">
                  {draft.vendorId
                    ? "No items yet. Search below — this vendor's products come first."
                    : "No items yet. Choose a vendor to see its products, or add a line by hand."}
                </p>
                {vendorProducts.length > 1 && draft.vendorId && (
                  <button type="button" onClick={addAllProducts} className="shrink-0 text-xs font-medium text-[var(--accent)] hover:underline">
                    Add all {vendorProducts.length}
                  </button>
                )}
              </div>
            )}
            {draft.lines.length > 0 && (
              <div className="mb-2.5 space-y-1.5">
                <div className="hidden gap-2 px-1 text-[11px] font-medium text-[var(--text-faint)] md:grid md:grid-cols-[1.25rem_minmax(0,1fr)_6.25rem_6.75rem_5.75rem_5.75rem_3.25rem]">
                  <span>#</span>
                  <span>Description</span>
                  <span className="text-center">Qty</span>
                  <span className="text-center">Unit price ₹</span>
                  <span className="text-center">GST %</span>
                  <span className="text-right">Amount</span>
                  <span />
                </div>
                {draft.lines.map((line, i) => (
                  <div
                    key={line.key}
                    className="grid grid-cols-[1.25rem_minmax(0,1fr)_3.25rem] items-center gap-2 rounded-xl border border-[var(--panel-border)] p-2 md:border-0 md:p-0 md:px-1 md:grid-cols-[1.25rem_minmax(0,1fr)_6.25rem_6.75rem_5.75rem_5.75rem_3.25rem]"
                  >
                    <span className="text-xs text-[var(--text-muted)] tabular-nums">{i + 1}</span>
                    <input
                      value={line.description}
                      onChange={(e) => setLine(line.key, { description: e.target.value })}
                      list="po-products"
                      placeholder="Description"
                      aria-label={`Line ${i + 1} description`}
                      className={inputCls}
                    />
                    <div className="row-span-2 flex flex-col items-center gap-0.5 md:order-last md:row-span-1 md:flex-row md:justify-end">
                      <button
                        type="button"
                        onClick={() => moveLine(i, -1)}
                        disabled={i === 0}
                        aria-label="Move up"
                        className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-faint)] hover:bg-[var(--input-bg)] hover:text-[var(--text-primary)] disabled:opacity-30"
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M12 19V5M6 11l6-6 6 6" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => update({ lines: draft.lines.filter((l) => l.key !== line.key) })}
                        aria-label={`Remove line ${i + 1}`}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-faint)] hover:bg-[var(--input-bg)] hover:text-[var(--danger)]"
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden>
                          <path d="M6 6l12 12M18 6 6 18" />
                        </svg>
                      </button>
                    </div>
                    {/* Phones: two labelled pairs (Qty + Price, GST + Amount); md+: plain table cells. */}
                    <div className="col-span-2 col-start-2 grid grid-cols-2 gap-x-2 gap-y-1.5 md:contents">
                      <label className="min-w-0">
                        <span className="mb-0.5 block text-[10.5px] text-[var(--text-faint)] md:hidden">Qty</span>
                        <NumberInput
                          value={line.quantity}
                          onChange={(n) => setLine(line.key, { quantity: n })}
                          aria-label={`Line ${i + 1} quantity`}
                        />
                      </label>
                      <label className="min-w-0">
                        <span className="mb-0.5 block text-[10.5px] text-[var(--text-faint)] md:hidden">Unit price ₹</span>
                        <NumberInput
                          value={line.unitPrice}
                          onChange={(n) => setLine(line.key, { unitPrice: n })}
                          aria-label={`Line ${i + 1} unit price`}
                        />
                      </label>
                      <label className="min-w-0">
                        <span className="mb-0.5 block text-[10.5px] text-[var(--text-faint)] md:hidden">GST %</span>
                        <NumberInput
                          value={line.gstPercent}
                          max={100}
                          stops={GST_SLABS}
                          onChange={(n) => setLine(line.key, { gstPercent: n })}
                          aria-label={`Line ${i + 1} GST percent`}
                        />
                      </label>
                      <div className="flex min-w-0 flex-col justify-end text-right md:block">
                        <span className="mb-0.5 block text-[10.5px] text-[var(--text-faint)] md:hidden">Amount</span>
                        <span className="block py-2 text-sm font-medium text-[var(--text-secondary)] tabular-nums md:py-0">
                          {formatMoney(lineAmount(line))}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <datalist id="po-products">
              {vendorProducts.map((p) => (
                <option key={p.id} value={p.description} />
              ))}
            </datalist>
            <div className="flex flex-wrap items-center gap-2">
              {masters.products.length > 0 && (
                <ProductPicker products={masters.products} vendors={vendors} vendorId={draft.vendorId} onPick={addProduct} />
              )}
              <button
                type="button"
                onClick={addBlankLine}
                className="h-9 rounded-xl border border-dashed border-[var(--input-border)] px-3.5 text-sm font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                + New line
              </button>
            </div>
            {masters.products.length === 0 && (
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                Tip: save products under{" "}
                <Link href="/masters" className="font-medium text-[var(--accent)] hover:underline">
                  Vendors &amp; Products
                </Link>{" "}
                to pick them here with their price and GST.
              </p>
            )}
          </Panel>

        </div>

        {/* ---------- Preview + actions ---------- */}
        <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          {/* Totals + actions card (desktop). Phones/tablets get the fixed bar below instead. */}
          <div className="hidden rounded-[2rem] border border-[var(--panel-border)] bg-[var(--panel-border)]/40 p-2 lg:block">
            <div className="rounded-[calc(2rem-0.5rem)] bg-[var(--panel-bg)] p-5 shadow-md">
              <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
                <div>
                  <div className="text-xs text-[var(--text-muted)]">Total net</div>
                  <div className="text-3xl leading-tight font-semibold tracking-[-0.02em] text-[var(--text-primary)] tabular-nums">
                    <span className="mr-0.5 text-xl font-medium text-[var(--text-muted)]">₹</span>
                    {formatMoney(totals.totalNet)}
                  </div>
                </div>
                <dl className="grid grid-cols-3 gap-x-5 text-right text-xs">
                  <div>
                    <dt className="text-[var(--text-muted)]">Subtotal</dt>
                    <dd className="font-medium text-[var(--text-secondary)] tabular-nums">{formatMoney(totals.subtotal)}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-muted)]">GST</dt>
                    <dd className="font-medium text-[var(--text-secondary)] tabular-nums">{formatMoney(totals.gst)}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-muted)]">Round off</dt>
                    <dd className="font-medium text-[var(--text-secondary)] tabular-nums">{formatRoundOff(totals.roundOff)}</dd>
                  </div>
                </dl>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {downloadButton("h-10 px-5")}
                {saveButton("h-10 px-4")}
                {statusLine}
              </div>
            </div>
          </div>

          {/* Preview: always shown on desktop; a collapsible section on smaller screens. It stays
              mounted while collapsed, because the PDF is drawn from it. */}
          <button
            type="button"
            onClick={() => setPreviewOpen((o) => !o)}
            aria-expanded={previewOpen}
            className="mt-1 flex w-full items-center justify-between rounded-2xl border border-[var(--panel-border)] bg-[var(--panel-bg)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] shadow-sm lg:hidden"
          >
            {previewOpen ? "Hide PO preview" : "Show PO preview"}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden className={previewOpen ? "rotate-180" : ""}>
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          <div ref={previewBoxRef} className={`w-full ${previewOpen ? "mt-3" : "h-0 overflow-hidden"} lg:mt-4 lg:h-auto lg:overflow-visible`}>
            <div
              className="overflow-hidden rounded-md shadow-xl ring-1 ring-black/5"
              style={{ width: PAGE_W * scale, height: sheetH * scale }}
            >
              <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: PAGE_W }}>
                <POPreview po={draft} ref={sheetRef} />
              </div>
            </div>
          </div>
        </div>

        {/* Fixed action bar on phones/tablets (sits above the phone tab bar). */}
        <div className="h-20 lg:hidden" aria-hidden />
        <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 border-t border-[var(--panel-border)] bg-[var(--panel-bg)]/95 px-3 py-2 shadow-[0_-8px_24px_-12px_var(--shadow-tint-strong)] backdrop-blur-xl sm:bottom-0 sm:pb-[calc(0.5rem+env(safe-area-inset-bottom))] lg:hidden">
          <div className="mx-auto flex max-w-3xl items-center gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-base leading-tight font-semibold text-[var(--accent)] tabular-nums">₹{formatMoney(totals.totalNet)}</div>
              <div className="truncate text-[11px] leading-tight">{statusLine}</div>
            </div>
            {saveButton("h-10 px-3.5")}
            {downloadButton("h-10 px-4")}
          </div>
        </div>
      </div>
    </div>
  );
}
