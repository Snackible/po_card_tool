"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { POMeta } from "@/lib/types";
import { formatMoney } from "@/lib/po";
import DownloadPOButton from "./DownloadPOButton";
import DeletePOButton from "./DeletePOButton";

export type SavedPOView = POMeta & { poDateLabel: string; savedLabel: string };

const dateInput =
  "mt-1 block h-10 w-full rounded-full border border-[var(--input-border)] bg-[var(--panel-bg)] px-3.5 text-base text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none sm:w-44 sm:text-sm";

export default function SavedPOList({ pos }: { pos: SavedPOView[] }) {
  const [query, setQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const haystacks = useMemo(
    () =>
      new Map(
        pos.map((p) => [
          p.id,
          [p.poNumber, p.vendorName, p.fileLabel, p.shipToCity, p.poDateLabel, formatMoney(p.totalNet), String(p.totalNet)]
            .join(" ")
            .toLowerCase(),
        ])
      ),
    [pos]
  );
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtering = tokens.length > 0 || Boolean(dateFrom) || Boolean(dateTo);
  const visible = pos.filter((p) => {
    const text = haystacks.get(p.id) ?? "";
    if (!tokens.every((t) => text.includes(t))) return false;
    if (dateFrom && p.poDate < dateFrom) return false;
    if (dateTo && p.poDate > dateTo) return false;
    return true;
  });

  function clearAll() {
    setQuery("");
    setDateFrom("");
    setDateTo("");
  }

  return (
    <>
      <div className="relative mb-3">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--text-faint)]"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search PO no., vendor, city, amount"
          aria-label="Search saved POs"
          className="h-11 w-full rounded-full border border-[var(--input-border)] bg-[var(--panel-bg)] pr-4 pl-10 text-base sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:border-[var(--accent)] focus:outline-none"
        />
      </div>

      <div className="mb-4 grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap sm:gap-3">
        <label className="min-w-0 text-[11px] font-medium text-[var(--text-muted)]">
          PO date from
          <input
            type="date"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(e) => {
              setDateFrom(e.target.value);
              if (e.target.value && (!dateTo || dateTo < e.target.value)) setDateTo(e.target.value);
            }}
            className={dateInput}
          />
        </label>
        <label className="min-w-0 text-[11px] font-medium text-[var(--text-muted)]">
          To
          <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} className={dateInput} />
        </label>
        {filtering && (
          <div className="col-span-2 flex items-center justify-between gap-3 sm:ml-auto sm:justify-end">
            <span className="text-xs text-[var(--text-muted)]">
              {visible.length} of {pos.length}
            </span>
            <button type="button" onClick={clearAll} className="text-xs font-medium text-[var(--accent)] hover:underline">
              Clear filters
            </button>
          </div>
        )}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--panel-border)] bg-[var(--panel-bg)] px-6 py-14 text-center text-sm text-[var(--text-secondary)]">
          No purchase orders match these filters.
        </div>
      ) : (
        <div className="rounded-[2rem] border border-[var(--panel-border)] bg-[var(--panel-border)]/40 p-1.5 sm:p-2">
          <div className="divide-y divide-[var(--panel-border)] overflow-hidden rounded-[calc(2rem-0.375rem)] bg-[var(--panel-bg)] shadow-sm sm:rounded-[calc(2rem-0.5rem)]">
            {visible.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3.5 hover:bg-[var(--input-bg)]">
                <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="font-semibold text-[var(--text-primary)] tabular-nums">{p.poNumber}</span>
                    <span className="truncate text-[var(--text-secondary)]">{p.vendorName || "No vendor"}</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[var(--text-muted)] tabular-nums">
                    <span>{p.poDateLabel}</span>
                    <span aria-hidden>&middot;</span>
                    <span>
                      {p.itemCount} item{p.itemCount === 1 ? "" : "s"}
                    </span>
                    {p.shipToCity && (
                      <>
                        <span aria-hidden>&middot;</span>
                        <span>{p.shipToCity}</span>
                      </>
                    )}
                    <span aria-hidden>&middot;</span>
                    <span className="font-medium text-[var(--text-secondary)]">₹{formatMoney(p.totalNet)}</span>
                    <span aria-hidden>&middot;</span>
                    <span>
                      {p.updatedAt ? "edited" : "saved"} {p.savedLabel}
                    </span>
                  </div>
                </div>
                <div className="flex w-full shrink-0 items-center gap-5 pt-1 text-sm font-medium sm:w-auto sm:gap-3 sm:pt-0 sm:text-xs">
                  <DownloadPOButton id={p.id} />
                  <Link href={`/?edit=${p.id}`} className="text-[var(--text-secondary)] hover:text-[var(--accent)]">
                    Edit
                  </Link>
                  <Link href={`/?from=${p.id}`} className="text-[var(--text-secondary)] hover:text-[var(--accent)]">
                    Duplicate
                  </Link>
                  <DeletePOButton id={p.id} name={p.poNumber} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
