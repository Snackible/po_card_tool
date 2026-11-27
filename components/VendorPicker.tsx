"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Vendor } from "@/lib/types";
import { revealDropdown } from "./fields";

function haystack(v: Vendor): string {
  return [v.companyName, v.name, v.shortName, v.vendorNo, v.email, ...v.addresses.flatMap((a) => [a.label, a.city, a.gstNo])]
    .join(" ")
    .toLowerCase();
}

function initials(v: Vendor): string {
  const words = (v.companyName || v.name || "?").replace(/[^a-z0-9 ]/gi, " ").trim().split(/\s+/);
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}

function Highlight({ text, tokens }: { text: string; tokens: string[] }) {
  const t = tokens.find((tok) => tok && text.toLowerCase().includes(tok));
  if (!t) return <>{text}</>;
  const i = text.toLowerCase().indexOf(t);
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-sm bg-[var(--accent-soft-bg)] px-0.5 text-[var(--accent-soft-fg)]">{text.slice(i, i + t.length)}</mark>
      {text.slice(i + t.length)}
    </>
  );
}

const NEW = "__new__";

/** Searchable vendor combobox: type to filter by name, short name, city, GST no. or vendor no. */
export default function VendorPicker({
  vendors,
  value,
  onChange,
  isNew = false,
}: {
  vendors: Vendor[];
  value: string | null;
  onChange: (vendorId: string | null) => void;
  /** With no vendor selected: true shows "New vendor", false a "Choose a vendor" prompt. */
  isNew?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const selected = vendors.find((v) => v.id === value) ?? null;
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = useMemo(() => {
    const sorted = [...vendors].sort((a, b) => (a.companyName || a.name).localeCompare(b.companyName || b.name));
    return tokens.length ? sorted.filter((v) => tokens.every((t) => haystack(v).includes(t))) : sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendors, query]);
  const options = [...results.map((v) => v.id), NEW];

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    function onDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function openPicker() {
    setQuery("");
    setActive(value ? Math.max(0, options.indexOf(value)) : isNew ? options.length - 1 : 0);
    setOpen(true);
    revealDropdown(rootRef.current);
  }

  function choose(id: string) {
    onChange(id === NEW ? null : id);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openPicker())}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex h-9 w-full min-w-0 items-center gap-2.5 rounded-xl border bg-[var(--input-bg)] pr-3 pl-1.5 text-left text-sm text-[var(--text-primary)] focus:outline-none ${
          open ? "border-[var(--accent)]" : "border-[var(--input-border)] hover:border-[var(--text-faint)]"
        }`}
      >
        {selected ? (
          <>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--accent-soft-bg)] text-[9px] font-bold text-[var(--accent-soft-fg)]">
              {initials(selected)}
            </span>
            <span className="min-w-0 flex-1 truncate font-medium">{selected.companyName || selected.name}</span>
            {selected.shortName && selected.shortName !== (selected.companyName || selected.name) && (
              <span className="hidden shrink-0 rounded-md bg-[var(--panel-border)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] sm:inline">
                {selected.shortName}
              </span>
            )}
          </>
        ) : (
          <>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-dashed border-[var(--text-faint)] text-sm text-[var(--text-muted)]">
              +
            </span>
            <span className={`min-w-0 flex-1 truncate ${isNew ? "text-[var(--text-secondary)]" : "text-[var(--text-faint)]"}`}>
              {isNew ? "New vendor" : "Choose a vendor…"}
            </span>
          </>
        )}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="shrink-0 text-[var(--text-faint)]" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div className="animate-modal-in absolute top-[calc(100%+6px)] right-0 left-0 z-30 min-w-[18rem] overflow-hidden rounded-2xl border border-[var(--panel-border)] bg-[var(--panel-bg)] shadow-xl">
          <div className="relative border-b border-[var(--panel-border)] p-2">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-5 -translate-y-1/2 text-[var(--text-faint)]"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              placeholder="Search name, city, GST no…"
              role="combobox"
              aria-controls={listId}
              aria-expanded
              aria-activedescendant={`${listId}-${active}`}
              className="h-9 w-full rounded-lg bg-[var(--input-bg)] pr-3 pl-9 text-base sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:outline-none"
            />
          </div>
          <ul ref={listRef} id={listId} role="listbox" className="max-h-72 overflow-y-auto p-1.5">
            {results.length === 0 && (
              <li className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">No vendor matches “{query.trim()}”.</li>
            )}
            {results.map((v, i) => {
              const cities = [...new Set(v.addresses.map((a) => a.city).filter(Boolean))];
              return (
                <li
                  key={v.id}
                  id={`${listId}-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={v.id === value}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(v.id)}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-2 ${active === i ? "bg-[var(--input-bg)]" : ""}`}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft-bg)] text-[10px] font-bold text-[var(--accent-soft-fg)]">
                    {initials(v)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                        <Highlight text={v.companyName || v.name} tokens={tokens} />
                      </span>
                      {v.shortName && v.shortName !== (v.companyName || v.name) && (
                        <span className="shrink-0 rounded-md bg-[var(--panel-border)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                          <Highlight text={v.shortName} tokens={tokens} />
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-[11px] text-[var(--text-muted)]">
                      {[
                        cities.join(", "),
                        v.addresses.length > 1 ? `${v.addresses.length} addresses` : v.addresses[0]?.gstNo,
                        v.vendorNo && `Vendor no. ${v.vendorNo}`,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "No address yet"}
                    </span>
                  </span>
                  {v.id === value && (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-[var(--accent)]" aria-hidden>
                      <path d="m5 12 5 5L20 7" />
                    </svg>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="border-t border-[var(--panel-border)] p-1.5">
            <div
              id={`${listId}-${results.length}`}
              data-index={results.length}
              role="option"
              aria-selected={value === null && isNew}
              onMouseEnter={() => setActive(results.length)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(NEW)}
              className={`flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-2 text-sm font-medium text-[var(--accent)] ${
                active === results.length ? "bg-[var(--accent-soft-bg)]" : ""
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-dashed border-current text-base">+</span>
              New vendor
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
