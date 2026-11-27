"use client";

import { useState, type ReactNode } from "react";

export const inputCls =
  "h-9 w-full min-w-0 rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] px-3 text-base text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:border-[var(--accent)] focus:outline-none sm:text-sm";

export function Field({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block min-w-0 text-[11px] font-medium text-[var(--text-muted)] ${className}`}>
      <span className="mb-1 block">{label}</span>
      {children}
    </label>
  );
}

export function TextInput({
  value,
  onChange,
  ...rest
}: { value: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return <input {...rest} value={value} onChange={(e) => onChange(e.target.value)} className={`${inputCls} ${rest.className ?? ""}`} />;
}

export function TextArea({ value, onChange, rows = 3 }: { value: string; onChange: (v: string) => void; rows?: number }) {
  return (
    <textarea
      value={value}
      rows={rows}
      onChange={(e) => onChange(e.target.value)}
      className={`${inputCls} h-auto resize-y py-2 leading-snug`}
    />
  );
}

// Keeps the raw text while typing (so "12." or "" don't snap back), and reports parsed numbers.
// The - / + buttons step by `step`, or jump between `stops` (e.g. GST slabs) when given; the
// arrow keys do the same. Buttons are skipped in the tab order: the field itself takes arrows.
export function NumberInput({
  value,
  onChange,
  className = "",
  min = 0,
  max,
  step = 1,
  stops,
  stepper = true,
  compact = false,
  ...rest
}: {
  value: number;
  onChange: (v: number) => void;
  className?: string;
  min?: number;
  max?: number;
  step?: number;
  stops?: number[];
  stepper?: boolean;
  compact?: boolean;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "min" | "max" | "step">) {
  const [text, setText] = useState(String(value));
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    if (Number(text) !== value) setText(String(value));
  }

  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min, n));
  function commit(n: number) {
    const next = clamp(Math.round(n * 10000) / 10000);
    setText(String(next));
    setLastValue(next);
    onChange(next);
  }
  function bump(dir: 1 | -1) {
    if (stops?.length) {
      const sorted = [...stops].sort((a, b) => a - b);
      const target = dir > 0 ? sorted.find((s) => s > value) : [...sorted].reverse().find((s) => s < value);
      commit(target ?? value);
    } else {
      commit(value + dir * step);
    }
  }
  const atMin = value <= min;
  const atMax = max != null && value >= max;
  const label = String(rest["aria-label"] ?? "value").toLowerCase();

  const input = (
    <input
      {...rest}
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step="any"
      value={text}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          bump(e.key === "ArrowUp" ? 1 : -1);
        }
        rest.onKeyDown?.(e);
      }}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        const next = e.target.value === "" || !Number.isFinite(n) ? 0 : clamp(n);
        setLastValue(next);
        onChange(next);
      }}
      className={
        stepper
          ? `min-w-0 flex-1 bg-transparent px-0.5 text-center text-base text-[var(--text-primary)] tabular-nums outline-none [appearance:textfield] sm:text-sm [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${className}`
          : `${inputCls} tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${className}`
      }
    />
  );
  if (!stepper) return input;

  const btn =
    "flex w-7 shrink-0 items-center justify-center text-[var(--text-muted)] hover:bg-[var(--panel-border)]/70 hover:text-[var(--text-primary)] active:bg-[var(--panel-border)] disabled:pointer-events-none disabled:opacity-30";
  return (
    <div
      className={`flex ${compact ? "h-8" : "h-9"} w-full min-w-0 items-stretch overflow-hidden rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] focus-within:border-[var(--accent)]`}
    >
      <button type="button" tabIndex={-1} onClick={() => bump(-1)} disabled={atMin} aria-label={`Decrease ${label}`} className={btn}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden>
          <path d="M5 12h14" />
        </svg>
      </button>
      {input}
      <button type="button" tabIndex={-1} onClick={() => bump(1)} disabled={atMax} aria-label={`Increase ${label}`} className={btn}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>
  );
}

export function Panel({
  title,
  action,
  step,
  children,
}: {
  title: string;
  action?: ReactNode;
  /** Shows the section's place in the PO flow (1 Details, 2 Vendor, ...). */
  step?: number;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[1.25rem] border border-[var(--panel-border)] bg-[var(--panel-bg)] p-3.5 shadow-sm sm:p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight text-[var(--text-primary)]">
          {step != null && (
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[var(--accent-soft-bg)] text-[11px] font-semibold text-[var(--accent-soft-fg)] tabular-nums">
              {step}
            </span>
          )}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Select({
  value,
  onChange,
  children,
}: {
  value: string;
  onChange: (v: string) => void;
  children: ReactNode;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputCls} cursor-pointer pr-8`}>
      {children}
    </select>
  );
}

/** On phones/tablets, scroll an opened dropdown near the top so the fixed bottom bars don't cover its list. */
export function revealDropdown(el: HTMLElement | null) {
  if (!el || window.innerWidth >= 1024) return;
  const top = el.getBoundingClientRect().top + window.scrollY - 72;
  window.scrollTo({ top, behavior: "smooth" });
}
