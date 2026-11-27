"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Product, Vendor } from "@/lib/types";
import { revealDropdown } from "./fields";

type Row = { kind: "head"; label: string } | { kind: "item"; product: Product; vendorName: string };

/**
 * Compact searchable "add a product" box. With a vendor chosen it lists that vendor's
 * products (plus general ones); typing searches every vendor's products.
 */
export default function ProductPicker({
  products,
  vendors,
  vendorId,
  onPick,
}: {
  products: Product[];
  vendors: Vendor[];
  vendorId: string | null;
  onPick: (p: Product) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const vendorName = useMemo(() => new Map(vendors.map((v) => [v.id, v.companyName || v.name])), [vendors]);
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

  const rows: Row[] = useMemo(() => {
    const matches = (p: Product) => {
      const text = `${p.description} ${p.category ?? ""} ${vendorName.get(p.vendorId ?? "") ?? ""}`.toLowerCase();
      return tokens.every((t) => text.includes(t));
    };
    const mine = products.filter((p) => (p.vendorId === vendorId || !p.vendorId) && matches(p));
    const others = tokens.length ? products.filter((p) => p.vendorId && p.vendorId !== vendorId && matches(p)) : [];
    const out: Row[] = [];
    const item = (p: Product): Row => ({ kind: "item", product: p, vendorName: vendorName.get(p.vendorId ?? "") ?? "" });
    if (mine.length) {
      if (others.length) out.push({ kind: "head", label: vendorId ? `From ${vendorName.get(vendorId) ?? "this vendor"}` : "General" });
      out.push(...mine.map(item));
    }
    if (others.length) {
      out.push({ kind: "head", label: "Other vendors" });
      out.push(...others.slice(0, 60).map(item));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, vendorId, query, vendorName]);
  const items = rows.flatMap((r, i) => (r.kind === "item" ? [i] : []));

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-row="${items[active]}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, items]);

  function pick(i: number) {
    const row = rows[items[i]];
    if (row?.kind !== "item") return;
    onPick(row.product);
    setQuery("");
    setActive(0);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (open) pick(active);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className="relative min-w-48 flex-1">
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
        <path d="M12 5v14M5 12h14" />
      </svg>
      <input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => {
          setOpen(true);
          revealDropdown(rootRef.current);
        }}
        onKeyDown={onKeyDown}
        placeholder="Add a product — type to search"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label="Add a product"
        className="h-9 w-full rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] pr-3 pl-8 text-base text-[var(--text-primary)] sm:text-sm placeholder:text-[var(--text-faint)] focus:border-[var(--accent)] focus:outline-none"
      />
      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          className="animate-modal-in absolute top-[calc(100%+4px)] right-0 left-0 z-30 max-h-72 overflow-y-auto rounded-xl border border-[var(--panel-border)] bg-[var(--panel-bg)] p-1 shadow-xl"
        >
          {rows.length === 0 && (
            <li className="px-3 py-3 text-center text-xs text-[var(--text-muted)]">
              {tokens.length ? "No product matches." : "This vendor has no products yet — type to search all."}
            </li>
          )}
          {rows.map((row, i) =>
            row.kind === "head" ? (
              <li key={`h-${row.label}`} className="px-2.5 pt-2 pb-1 text-[11px] font-medium text-[var(--text-faint)]">
                {row.label}
              </li>
            ) : (
              <li
                key={row.product.id}
                data-row={i}
                role="option"
                aria-selected={items[active] === i}
                onMouseEnter={() => setActive(items.indexOf(i))}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(items.indexOf(i))}
                className={`flex cursor-pointer items-baseline gap-2 rounded-lg px-2.5 py-1.5 ${items[active] === i ? "bg-[var(--input-bg)]" : ""}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-[var(--text-primary)]">{row.product.description}</span>
                  {(row.product.category || (row.product.vendorId !== vendorId && row.vendorName)) && (
                    <span className="block truncate text-[10.5px] text-[var(--text-muted)]">
                      {[row.product.vendorId !== vendorId ? row.vendorName : "", row.product.category].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-xs font-medium text-[var(--text-secondary)] tabular-nums">₹{row.product.unitPrice}</span>
                <span className="w-8 shrink-0 text-right text-[10.5px] text-[var(--text-faint)] tabular-nums">{row.product.gstPercent}%</span>
              </li>
            )
          )}
        </ul>
      )}
    </div>
  );
}
