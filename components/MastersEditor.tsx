"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Masters, Product, ShipTo, Vendor, VendorAddress } from "@/lib/types";
import type { SheetInfo } from "@/lib/storage";
import { DEFAULT_GST, GST_SLABS } from "@/lib/po";
import { Field, NumberInput, Panel, TextArea, TextInput, inputCls } from "./fields";

type Tab = "vendors" | "products" | "shipTos" | "company";

const uid = () => Math.random().toString(36).slice(2, 12);
const SHEET_URL = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;

function tokensOf(q: string) {
  return q.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative min-w-[12rem] flex-1">
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--text-faint)]"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 w-full rounded-full border border-[var(--input-border)] bg-[var(--panel-bg)] pr-3 pl-9 text-base sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:border-[var(--accent)] focus:outline-none"
      />
    </div>
  );
}

function Badge({ sheet }: { sheet: boolean }) {
  return sheet ? (
    <span className="shrink-0 rounded-md border border-[var(--panel-border)] px-1.5 py-px text-[10.5px] font-medium text-[var(--text-muted)]">
      Sheet
    </span>
  ) : (
    <span className="shrink-0 rounded-md bg-[var(--accent-soft-bg)] px-1.5 py-px text-[10.5px] font-medium text-[var(--accent-soft-fg)]">
      In app
    </span>
  );
}

export default function MastersEditor({
  initial,
  sheetVendors,
  sheetProducts,
  sheetInfo,
  sheetId,
}: {
  initial: Masters;
  sheetVendors: Vendor[];
  sheetProducts: Product[];
  sheetInfo: SheetInfo;
  sheetId: string | null;
}) {
  const router = useRouter();
  const [m, setM] = useState<Masters>(initial);
  const [tab, setTab] = useState<Tab>("vendors");
  const [open, setOpen] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [vq, setVq] = useState("");
  const [pq, setPq] = useState("");
  const [pVendor, setPVendor] = useState("");
  // Ids already stored in the app; anything else in the lists is new and goes to the sheet on save.
  const [storedIds, setStoredIds] = useState(() => new Set([...initial.vendors.map((v) => v.id), ...initial.products.map((p) => p.id)]));
  // Unsaved edits to vendors/products that live in the Google Sheet, keyed by id. Saving writes them to the sheet.
  const [vEdits, setVEdits] = useState<Record<string, Vendor>>({});
  const [pEdits, setPEdits] = useState<Record<string, Product>>({});

  const sheetVendorById = useMemo(() => new Map(sheetVendors.map((v) => [v.id, v])), [sheetVendors]);
  const sheetProductById = useMemo(() => new Map(sheetProducts.map((p) => [p.id, p])), [sheetProducts]);
  const categories = useMemo(
    () => [...new Set(sheetProducts.map((p) => p.category).filter(Boolean) as string[])].sort(),
    [sheetProducts]
  );
  const allVendors = useMemo(() => [...sheetVendors.map((v) => vEdits[v.id] ?? v), ...m.vendors], [sheetVendors, vEdits, m.vendors]);
  const allProducts = useMemo(() => [...sheetProducts.map((p) => pEdits[p.id] ?? p), ...m.products], [sheetProducts, pEdits, m.products]);
  const vendorName = useMemo(() => new Map(allVendors.map((v) => [v.id, v.companyName || v.name])), [allVendors]);
  const productCount = useMemo(() => {
    const c = new Map<string, number>();
    for (const p of allProducts) if (p.vendorId) c.set(p.vendorId, (c.get(p.vendorId) ?? 0) + 1);
    return c;
  }, [allProducts]);

  const vTokens = tokensOf(vq);
  const shownVendors = allVendors.filter((v) => {
    if (!vTokens.length || v.id === open) return true;
    const text = [v.companyName, v.name, v.shortName, v.vendorNo, v.email, v.contactPerson, ...v.addresses.flatMap((a) => [a.label, a.city, a.gstNo, a.phone])]
      .join(" ")
      .toLowerCase();
    return vTokens.every((t) => text.includes(t));
  });
  const pTokens = tokensOf(pq);
  const shownProducts = allProducts.filter((p) => {
    if (pVendor && (p.vendorId ?? "") !== (pVendor === "__none" ? "" : pVendor)) return false;
    if (!pTokens.length) return true;
    const text = `${p.description} ${p.category ?? ""} ${vendorName.get(p.vendorId ?? "") ?? ""}`.toLowerCase();
    return pTokens.every((t) => text.includes(t));
  });

  function change(next: Masters) {
    setM(next);
    setDirty(true);
    setStatus("");
  }
  // One updater for both kinds of vendor: sheet vendors collect edits, app vendors change in place.
  function editVendor(id: string, fn: (v: Vendor) => Vendor) {
    const base = sheetVendorById.get(id);
    if (base) {
      setVEdits((e) => ({ ...e, [id]: fn(e[id] ?? base) }));
      setDirty(true);
      setStatus("");
    } else {
      change({ ...m, vendors: m.vendors.map((v) => (v.id === id ? fn(v) : v)) });
    }
  }
  const setVendor = (id: string, patch: Partial<Vendor>) => editVendor(id, (v) => ({ ...v, ...patch }));
  const setAddress = (vendorId: string, addressId: string, patch: Partial<VendorAddress>) =>
    editVendor(vendorId, (v) => ({ ...v, addresses: v.addresses.map((a) => (a.id === addressId ? { ...a, ...patch } : a)) }));
  const addAddress = (vendorId: string) =>
    editVendor(vendorId, (v) => ({ ...v, addresses: [...v.addresses, { id: uid(), label: "", address: "", city: "", phone: "", gstNo: "" }] }));
  const removeAddress = (vendorId: string, addressId: string) =>
    editVendor(vendorId, (v) => ({ ...v, addresses: v.addresses.filter((a) => a.id !== addressId) }));
  const setShip = (id: string, patch: Partial<ShipTo>) =>
    change({ ...m, shipTos: m.shipTos.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  function setProduct(id: string, patch: Partial<Product>) {
    const base = sheetProductById.get(id);
    if (base) {
      setPEdits((e) => ({ ...e, [id]: { ...(e[id] ?? base), ...patch } }));
      setDirty(true);
      setStatus("");
    } else {
      change({ ...m, products: m.products.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
    }
  }

  async function save() {
    setSaving(true);
    try {
      const sheetEdits = {
        vendors: Object.values(vEdits).map((after) => ({ before: sheetVendorById.get(after.id), after })).filter((e) => e.before),
        products: Object.values(pEdits).map((after) => ({ before: sheetProductById.get(after.id), after })).filter((e) => e.before),
      };
      const res = await fetch("/api/masters", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...m, sheetEdits }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not save");
      setM(data.masters);
      setStoredIds(new Set([...data.masters.vendors.map((v: Vendor) => v.id), ...data.masters.products.map((p: Product) => p.id)]));
      setDirty(false);
      if (!data.sheetError) {
        setVEdits({});
        setPEdits({});
      }
      const count = (n: number, what: string) => n && `${n} ${what}${n === 1 ? "" : "s"}`;
      const { vendors: pv, products: pp } = data.pushed as { vendors: number; products: number };
      const { vendors: uv, products: up } = data.updated as { vendors: number; products: number };
      const added = [count(pv, "vendor"), count(pp, "product")].filter(Boolean).join(" and ");
      const edited = [count(uv, "vendor"), count(up, "product")].filter(Boolean).join(" and ");
      const done = [added && `added ${added}`, edited && `updated ${edited}`].filter(Boolean).join(", ");
      setStatus(data.sheetError ?? (done ? `Saved · ${done} in the Google Sheet` : "Saved"));
      if (data.sheetError) setDirty(true);
      setOpen(null);
      router.refresh();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  async function refreshSheet() {
    setRefreshing(true);
    try {
      await fetch("/api/masters?refresh=1");
      router.refresh();
    } finally {
      setRefreshing(false);
    }
  }

  const TABS: { id: Tab; label: string; short?: string; count?: number }[] = [
    { id: "vendors", label: "Vendors", count: allVendors.length },
    { id: "products", label: "Products", count: allProducts.length },
    { id: "shipTos", label: "Ship-to", count: m.shipTos.length },
    { id: "company", label: "Company & defaults", short: "Company" },
  ];

  const addRowBtn =
    "h-9 rounded-xl border border-dashed border-[var(--input-border)] px-3.5 text-sm font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]";
  const listShell = "overflow-hidden rounded-2xl border border-[var(--panel-border)] bg-[var(--panel-bg)] shadow-sm";

  return (
    <div>
      {/* Sheet status + save bar */}
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--text-muted)]">
        {sheetInfo ? (
          <span>
            <span className="font-medium text-[var(--text-secondary)]">
              {sheetInfo.vendorCount} vendors · {sheetInfo.productCount} products
            </span>{" "}
            read live from “{sheetInfo.tabTitle.trim()}” ·{" "}
            {new Date(sheetInfo.fetchedAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}
          </span>
        ) : (
          <span className="text-[var(--danger)]">Google Sheet not connected — only vendors added here are listed.</span>
        )}
        <button type="button" onClick={refreshSheet} disabled={refreshing} className="font-medium text-[var(--accent)] hover:underline disabled:opacity-50">
          {refreshing ? "Refreshing…" : "Refresh from sheet"}
        </button>
        {sheetId && (
          <a href={SHEET_URL(sheetId)} target="_blank" rel="noreferrer" className="font-medium text-[var(--accent)] hover:underline">
            Open sheet ↗
          </a>
        )}
      </div>

      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="-mx-3 flex min-w-0 gap-1 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => {
                setTab(t.id);
                setOpen(null);
              }}
              className={`shrink-0 rounded-full border px-3 py-1 text-sm font-medium whitespace-nowrap ${
                tab === t.id
                  ? "border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent-soft-fg)]"
                  : "border-[var(--input-border)] text-[var(--text-secondary)] hover:bg-[var(--panel-bg)]"
              }`}
            >
              {t.short ? (
                <>
                  <span className="sm:hidden">{t.short}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                </>
              ) : (
                t.label
              )}
              {t.count != null && <span className="ml-1.5 tabular-nums opacity-60">{t.count}</span>}
            </button>
          ))}
        </div>
        <div className="hidden shrink-0 items-center gap-2.5 sm:flex">
          <span className={`text-xs ${status.startsWith("Saved") ? "text-[var(--accent)]" : "text-[var(--danger)]"}`}>
            {status || (dirty ? <span className="text-[var(--text-muted)]">Unsaved changes</span> : null)}
          </span>
          <button
            type="button"
            onClick={save}
            disabled={!dirty || saving}
            className="h-9 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>

      {/* Phones: save bar floats above the tab bar while there are unsaved changes. */}
      {(dirty || status) && (
        <div className="fixed inset-x-3 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex items-center justify-between gap-3 rounded-full border border-[var(--panel-border)] bg-[var(--panel-bg)]/95 py-1.5 pr-1.5 pl-4 shadow-xl backdrop-blur-xl sm:hidden">
          <span className={`truncate text-xs ${status.startsWith("Saved") ? "text-[var(--accent)]" : status ? "text-[var(--danger)]" : "text-[var(--text-muted)]"}`}>
            {status || "Unsaved changes"}
          </span>
          <button
            type="button"
            onClick={save}
            disabled={!dirty || saving}
            className="h-9 shrink-0 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)] disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      )}

      {/* ---------- Vendors ---------- */}
      {tab === "vendors" && (
        <div>
          <div className="mb-2 flex gap-2">
            <SearchBox value={vq} onChange={setVq} placeholder="Search vendors" />
            <button
              type="button"
              className={addRowBtn}
              onClick={() => {
                const id = uid();
                change({
                  ...m,
                  vendors: [
                    ...m.vendors,
                    { id, shortName: "", name: "", companyName: "", email: "", vendorNo: "", addresses: [{ id: uid(), label: "", address: "", city: "", phone: "", gstNo: "" }] },
                  ],
                });
                setOpen(id);
                setVq("");
              }}
            >
              + New vendor
            </button>
          </div>
          <div className={`${listShell} divide-y divide-[var(--panel-border)]`}>
            {shownVendors.length === 0 && <p className="px-4 py-6 text-center text-sm text-[var(--text-muted)]">No vendor matches.</p>}
            {shownVendors.map((v) => {
              const isSheet = v.source === "sheet";
              const isOpen = open === v.id;
              return (
                <div key={v.id}>
                  <button
                    type="button"
                    onClick={() => setOpen(isOpen ? null : v.id)}
                    aria-expanded={isOpen}
                    className={`grid w-full grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2 text-left sm:grid-cols-[3.5rem_minmax(0,1.3fr)_minmax(0,1fr)_4.5rem_auto] ${
                      isOpen ? "bg-[var(--input-bg)]" : "hover:bg-[var(--input-bg)]"
                    }`}
                  >
                    <span className="truncate font-mono text-[11px] text-[var(--text-faint)]">{v.vendorNo || "—"}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-[var(--text-primary)]">{v.companyName || v.name || "New vendor"}</span>
                      <span className="block truncate text-[11px] text-[var(--text-muted)] sm:hidden">
                        {v.addresses.map((a) => a.city || a.label).filter(Boolean).join(", ")}
                      </span>
                    </span>
                    <span className="hidden truncate text-xs text-[var(--text-muted)] sm:block">
                      {v.addresses.map((a) => a.city || a.label).filter(Boolean).join(", ") || "No address"}
                      {v.addresses.length > 1 && <span className="text-[var(--text-faint)]"> · {v.addresses.length} addresses</span>}
                    </span>
                    <span className="hidden text-right text-xs text-[var(--text-muted)] tabular-nums sm:block">
                      {productCount.get(v.id) ?? 0} items
                    </span>
                    <Badge sheet={isSheet} />
                  </button>

                  {isOpen && isSheet && (
                    <div className="bg-[var(--input-bg)]/60 px-3 pt-1 pb-3">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        <Field label="Vendor name">
                          <TextInput value={v.companyName} onChange={(x) => setVendor(v.id, { companyName: x, name: x, shortName: x })} />
                        </Field>
                        <Field label="Contact person (POC)">
                          <TextInput value={v.contactPerson ?? ""} onChange={(x) => setVendor(v.id, { contactPerson: x })} />
                        </Field>
                        <Field label="Email" className="col-span-2 sm:col-span-1">
                          <TextInput type="email" value={v.email} onChange={(x) => setVendor(v.id, { email: x })} />
                        </Field>
                      </div>
                      {v.addresses.map((a, i) => {
                        const saved = sheetVendorById.get(v.id)?.addresses.some((b) => b.id === a.id);
                        return (
                          <div key={a.id} className="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-[var(--panel-border)] p-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                            <Field label={saved ? `Address ${i + 1}${a.city ? ` · ${a.city}` : ""}` : "New address"} className="col-span-2 sm:col-span-1">
                              <TextArea value={a.address} onChange={(x) => setAddress(v.id, a.id, { address: x })} rows={2} />
                            </Field>
                            <Field label="Phone">
                              <TextInput value={a.phone} onChange={(x) => setAddress(v.id, a.id, { phone: x })} />
                            </Field>
                            <Field label="GST no.">
                              <TextInput value={a.gstNo} onChange={(x) => setAddress(v.id, a.id, { gstNo: x })} />
                            </Field>
                            {saved ? (
                              <span className="hidden sm:block" />
                            ) : (
                              <button
                                type="button"
                                onClick={() => removeAddress(v.id, a.id)}
                                aria-label="Remove new address"
                                className="self-end pb-2 text-xs text-[var(--text-faint)] hover:text-[var(--danger)]"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        );
                      })}
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <button type="button" onClick={() => addAddress(v.id)} className="text-xs font-medium text-[var(--accent)] hover:underline">
                          + Add address
                        </button>
                        <p className="text-[11px] text-[var(--text-faint)]">
                          Saving updates every row of {v.vendorNo || "this vendor"} in the Google Sheet. Edit prices under Products.
                        </p>
                      </div>
                    </div>
                  )}

                  {isOpen && !isSheet && (
                    <div className="bg-[var(--input-bg)]/60 px-3 pt-1 pb-3">
                      {!storedIds.has(v.id) && sheetInfo ? (
                        <>
                          <p className="mb-2 text-[11px] text-[var(--text-muted)]">
                            Saving adds this vendor to the Google Sheet under the next vendor code. Products you add for it
                            under Products go there too.
                          </p>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            <Field label="Vendor name">
                              <TextInput value={v.companyName} onChange={(x) => setVendor(v.id, { companyName: x, name: x })} />
                            </Field>
                            <Field label="Contact person (POC)">
                              <TextInput value={v.contactPerson ?? ""} onChange={(x) => setVendor(v.id, { contactPerson: x })} />
                            </Field>
                            <Field label="Email" className="col-span-2 sm:col-span-1">
                              <TextInput type="email" value={v.email} onChange={(x) => setVendor(v.id, { email: x })} />
                            </Field>
                          </div>
                        </>
                      ) : (
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                          <Field label="Name">
                            <TextInput value={v.name} onChange={(x) => setVendor(v.id, { name: x })} />
                          </Field>
                          <Field label="Company name">
                            <TextInput value={v.companyName} onChange={(x) => setVendor(v.id, { companyName: x })} />
                          </Field>
                          <Field label="File name label">
                            <TextInput value={v.shortName} onChange={(x) => setVendor(v.id, { shortName: x })} />
                          </Field>
                          <Field label="Email">
                            <TextInput value={v.email} onChange={(x) => setVendor(v.id, { email: x })} />
                          </Field>
                          <Field label="Vendor no.">
                            <TextInput value={v.vendorNo} onChange={(x) => setVendor(v.id, { vendorNo: x })} />
                          </Field>
                        </div>
                      )}
                      {v.addresses.map((a, i) => (
                        <div key={a.id} className="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-[var(--panel-border)] p-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
                          <Field label={`Address ${i + 1} label`}>
                            <TextInput value={a.label} onChange={(x) => setAddress(v.id, a.id, { label: x })} placeholder="e.g. Factory" />
                          </Field>
                          <Field label="City">
                            <TextInput value={a.city} onChange={(x) => setAddress(v.id, a.id, { city: x })} />
                          </Field>
                          <Field label="Phone">
                            <TextInput value={a.phone} onChange={(x) => setAddress(v.id, a.id, { phone: x })} />
                          </Field>
                          <Field label="GST no.">
                            <TextInput value={a.gstNo} onChange={(x) => setAddress(v.id, a.id, { gstNo: x })} />
                          </Field>
                          <button
                            type="button"
                            onClick={() => removeAddress(v.id, a.id)}
                            aria-label={`Remove address ${i + 1}`}
                            className="self-end pb-2 text-xs text-[var(--text-faint)] hover:text-[var(--danger)]"
                          >
                            ✕
                          </button>
                          <Field label="Street address" className="col-span-2 sm:col-span-5">
                            <TextArea value={a.address} onChange={(x) => setAddress(v.id, a.id, { address: x })} rows={2} />
                          </Field>
                        </div>
                      ))}
                      <div className="mt-2 flex items-center justify-between">
                        <button type="button" onClick={() => addAddress(v.id)} className="text-xs font-medium text-[var(--accent)] hover:underline">
                          + Add address
                        </button>
                        <button
                          type="button"
                          onClick={() => change({ ...m, vendors: m.vendors.filter((x) => x.id !== v.id) })}
                          className="text-xs font-medium text-[var(--text-faint)] hover:text-[var(--danger)]"
                        >
                          Remove vendor
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ---------- Products ---------- */}
      {tab === "products" && (
        <div>
          <div className="mb-2 flex flex-wrap gap-2">
            <SearchBox value={pq} onChange={setPq} placeholder="Search products" />
            <select
              value={pVendor}
              onChange={(e) => setPVendor(e.target.value)}
              aria-label="Filter by vendor"
              className="h-9 min-w-0 flex-1 rounded-full border border-[var(--input-border)] bg-[var(--panel-bg)] px-3 text-base sm:max-w-56 sm:flex-none sm:text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            >
              <option value="">All vendors</option>
              <option value="__none">No vendor (general)</option>
              {allVendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.companyName || v.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={addRowBtn}
              onClick={() => {
                change({
                  ...m,
                  products: [...m.products, { id: uid(), description: "", unitPrice: 0, gstPercent: DEFAULT_GST, vendorId: pVendor && pVendor !== "__none" ? pVendor : null }],
                });
                setPq("");
              }}
            >
              + New product
            </button>
          </div>
          <datalist id="sheet-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <p className="mb-2 text-[11px] text-[var(--text-faint)]">
            Name, category, rate and GST are editable. Saving writes changes to the Google Sheet (the final rate column is recalculated).
          </p>
          <div className={listShell}>
            <div className="hidden gap-2 border-b border-[var(--panel-border)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-faint)] sm:grid sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_7rem_6.75rem_5.75rem_4rem]">
              <span>Product</span>
              <span className="hidden sm:block">Vendor</span>
              <span className="hidden sm:block">Category</span>
              <span className="text-right sm:text-center">Rate ₹</span>
              <span className="text-right sm:text-center">GST</span>
              <span />
            </div>
            <div className="max-h-[65vh] divide-y divide-[var(--panel-border)] overflow-y-auto">
              {shownProducts.length === 0 && <p className="px-4 py-6 text-center text-sm text-[var(--text-muted)]">No product matches.</p>}
              {shownProducts.slice(0, 400).map((p) =>
                p.source === "sheet" ? (
                  <div
                    key={p.id}
                    className={`grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_1.5rem] items-center gap-x-2 gap-y-1.5 px-3 py-2 sm:py-1.5 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_7rem_6.75rem_5.75rem_4rem] ${
                      pEdits[p.id] ? "bg-[var(--accent-soft-bg)]/40" : ""
                    }`}
                  >
                    <input
                      value={p.description}
                      onChange={(e) => setProduct(p.id, { description: e.target.value })}
                      aria-label="Product description"
                      className={`${inputCls} col-span-3 h-8 sm:col-span-1`}
                    />
                    <span className="col-span-3 row-start-3 truncate text-[11px] text-[var(--text-muted)] sm:col-span-1 sm:row-start-auto sm:text-xs sm:text-[var(--text-secondary)]">
                      {vendorName.get(p.vendorId ?? "") ?? "—"}
                    </span>
                    <input
                      value={p.category ?? ""}
                      onChange={(e) => setProduct(p.id, { category: e.target.value })}
                      list="sheet-categories"
                      aria-label="Category"
                      className={`${inputCls} hidden h-8 px-2 text-xs sm:block`}
                    />
                    <div className="col-start-1 row-start-2 min-w-0 sm:col-start-auto sm:row-start-auto">
                      <NumberInput value={p.unitPrice} onChange={(n) => setProduct(p.id, { unitPrice: n })} compact aria-label={`${p.description} rate`} />
                    </div>
                    <div className="col-span-2 col-start-2 row-start-2 min-w-0 sm:col-span-1 sm:col-start-auto sm:row-start-auto">
                      <NumberInput
                        value={p.gstPercent}
                        onChange={(n) => setProduct(p.id, { gstPercent: n })}
                        max={100}
                        stops={GST_SLABS}
                        compact
                        aria-label={`${p.description} GST percent`}
                      />
                    </div>
                    <span className="hidden justify-end sm:flex">
                      <Badge sheet />
                    </span>
                  </div>
                ) : (
                  <div
                    key={p.id}
                    className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_1.5rem] items-center gap-x-2 gap-y-1.5 px-3 py-2 sm:py-1.5 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_7rem_6.75rem_5.75rem_4rem]"
                  >
                    <input
                      value={p.description}
                      onChange={(e) => setProduct(p.id, { description: e.target.value })}
                      aria-label="Product description"
                      placeholder="Product name"
                      className={`${inputCls} col-span-2 h-8 sm:col-span-1`}
                    />
                    <select
                      value={p.vendorId ?? ""}
                      onChange={(e) => setProduct(p.id, { vendorId: e.target.value || null })}
                      aria-label="Vendor"
                      className={`${inputCls} col-span-3 row-start-3 h-8 px-2 text-xs sm:col-span-1 sm:row-start-auto`}
                    >
                      <option value="">General (any vendor)</option>
                      {allVendors.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.companyName || v.name}
                        </option>
                      ))}
                    </select>
                    <input
                      value={p.category ?? ""}
                      onChange={(e) => setProduct(p.id, { category: e.target.value })}
                      list="sheet-categories"
                      aria-label="Category"
                      className={`${inputCls} hidden h-8 px-2 text-xs sm:block`}
                    />
                    <div className="col-start-1 row-start-2 min-w-0 sm:col-start-auto sm:row-start-auto">
                      <NumberInput value={p.unitPrice} onChange={(n) => setProduct(p.id, { unitPrice: n })} compact aria-label="Rate" />
                    </div>
                    <div className="col-span-2 col-start-2 row-start-2 min-w-0 sm:col-span-1 sm:col-start-auto sm:row-start-auto">
                    <NumberInput
                      value={p.gstPercent}
                      onChange={(n) => setProduct(p.id, { gstPercent: n })}
                      max={100}
                      stops={GST_SLABS}
                      compact
                      aria-label="GST percent"
                    />
                    </div>
                    <span className="col-start-3 row-start-1 flex items-center justify-end sm:col-start-auto sm:row-start-auto">
                      <button
                        type="button"
                        onClick={() => change({ ...m, products: m.products.filter((x) => x.id !== p.id) })}
                        aria-label="Remove product"
                        className="text-xs text-[var(--text-faint)] hover:text-[var(--danger)]"
                      >
                        ✕
                      </button>
                    </span>
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------- Ship-to ---------- */}
      {tab === "shipTos" && (
        <div className="space-y-2">
          {m.shipTos.map((s) => (
            <Panel
              key={s.id}
              title={s.label || s.city || "New address"}
              action={
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => setOpen(open === s.id ? null : s.id)} className="text-xs font-medium text-[var(--accent)] hover:underline">
                    {open === s.id ? "Close" : "Edit"}
                  </button>
                  <button
                    type="button"
                    onClick={() => change({ ...m, shipTos: m.shipTos.filter((x) => x.id !== s.id) })}
                    className="text-xs font-medium text-[var(--text-faint)] hover:text-[var(--danger)]"
                  >
                    Remove
                  </button>
                </div>
              }
            >
              {open === s.id ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <Field label="Label (shown in the dropdown)">
                    <TextInput value={s.label} onChange={(x) => setShip(s.id, { label: x })} />
                  </Field>
                  <Field label="Company name" className="sm:col-span-2">
                    <TextInput value={s.companyName} onChange={(x) => setShip(s.id, { companyName: x })} />
                  </Field>
                  <Field label="Street address" className="col-span-2 sm:col-span-3">
                    <TextArea value={s.address} onChange={(x) => setShip(s.id, { address: x })} rows={3} />
                  </Field>
                  <Field label="City">
                    <TextInput value={s.city} onChange={(x) => setShip(s.id, { city: x })} />
                  </Field>
                  <Field label="Phone">
                    <TextInput value={s.phone} onChange={(x) => setShip(s.id, { phone: x })} />
                  </Field>
                  <Field label="GST no.">
                    <TextInput value={s.gstNo} onChange={(x) => setShip(s.id, { gstNo: x })} />
                  </Field>
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">{[s.companyName, s.city, s.gstNo && `GST ${s.gstNo}`].filter(Boolean).join(" · ")}</p>
              )}
            </Panel>
          ))}
          <button
            type="button"
            onClick={() => {
              const id = uid();
              change({ ...m, shipTos: [...m.shipTos, { id, label: "", companyName: "", address: "", city: "", phone: "", gstNo: "" }] });
              setOpen(id);
            }}
            className={`${addRowBtn} w-full`}
          >
            + New ship-to address
          </button>
        </div>
      )}

      {/* ---------- Company ---------- */}
      {tab === "company" && (
        <Panel title="Company & defaults for new POs">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Field label="Company name on the PO header (new line splits it)" className="col-span-2 sm:col-span-3">
              <TextArea value={m.company.headerName} onChange={(x) => change({ ...m, company: { ...m.company, headerName: x } })} rows={2} />
            </Field>
            <Field label="Buyer">
              <TextInput value={m.company.buyer} onChange={(x) => change({ ...m, company: { ...m.company, buyer: x } })} />
            </Field>
            <Field label="Deliver to (name)">
              <TextInput value={m.company.defaultDeliverTo} onChange={(x) => change({ ...m, company: { ...m.company, defaultDeliverTo: x } })} />
            </Field>
            <Field label="Payment terms">
              <TextInput value={m.company.defaultPaymentTerms} onChange={(x) => change({ ...m, company: { ...m.company, defaultPaymentTerms: x } })} />
            </Field>
            <Field label="Ship via">
              <TextInput value={m.company.defaultShipVia} onChange={(x) => change({ ...m, company: { ...m.company, defaultShipVia: x } })} />
            </Field>
            <Field label="Quantity unit">
              <TextInput value={m.company.defaultQtyUnit} onChange={(x) => change({ ...m, company: { ...m.company, defaultQtyUnit: x } })} />
            </Field>
          </div>
        </Panel>
      )}
    </div>
  );
}
