"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import ThemeToggle from "./ThemeToggle";

const LINKS = [
  {
    href: "/",
    label: "Create PO",
    short: "New PO",
    icon: (
      <>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5M12 11v6M9 14h6" />
      </>
    ),
  },
  {
    href: "/saved",
    label: "Saved POs",
    short: "Saved",
    icon: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="2" />
        <path d="M8 9h8M8 13h8M8 17h5" />
      </>
    ),
  },
  {
    href: "/masters",
    label: "Vendors & Products",
    short: "Vendors",
    icon: (
      <>
        <path d="M3 21h18M5 21V8l7-4 7 4v13" />
        <path d="M9 21v-6h6v6" />
      </>
    ),
  },
];

function BrandMark() {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden className="shrink-0 drop-shadow-sm">
      <defs>
        <linearGradient id="brand-mark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f07a1e" />
          <stop offset="1" stopColor="#b8480a" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#brand-mark)" />
      <path d="M9 5.5h10.5L24 10v16.5H9z" fill="#fff" />
      <path d="M19.5 5.5V10H24" fill="#b8480a" opacity=".22" />
      <rect x="11.5" y="12" width="10" height="2.4" rx=".6" fill="#f8cbad" />
      <path d="M12 17.4h9M12 20.4h9" stroke="#b8480a" strokeWidth="1.4" strokeLinecap="round" opacity=".55" />
      <path d="M16.5 23.4h4.5" stroke="#b8480a" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export default function Nav() {
  const pathname = usePathname();

  return (
    <>
      {/* Top bar: brand + links on tablet/desktop; brand + theme toggle only on phones. */}
      <header className="sticky top-0 z-40 px-3 pt-2 sm:top-3 sm:px-6 sm:pt-0 print:hidden">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-x-4 rounded-full border border-[var(--panel-border)] bg-[var(--panel-bg)]/80 py-1.5 pr-1.5 pl-3 shadow-md backdrop-blur-xl sm:py-2 sm:pr-3 sm:pl-5">
          <Link href="/" className="flex items-center gap-2 text-[16px] font-semibold tracking-tight text-[var(--text-primary)] sm:text-[17px]">
            <BrandMark />
            Snackible
            <span className="text-sm font-normal text-[var(--text-muted)]">PO Cards</span>
          </Link>
          <nav className="hidden items-center gap-1 text-sm font-medium text-[var(--text-secondary)] sm:ml-auto sm:flex">
            {LINKS.map((l) => {
              const active = pathname === l.href;
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full px-4 py-1.5 transition-colors ${
                    active
                      ? "bg-[var(--accent-soft-bg)] text-[var(--accent-soft-fg)]"
                      : "hover:bg-[var(--input-bg)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {l.label}
                </Link>
              );
            })}
          </nav>
          <div className="sm:ml-1 sm:border-l sm:border-[var(--panel-border)] sm:pl-2">
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Bottom tab bar on phones. */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--panel-border)] bg-[var(--panel-bg)]/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl sm:hidden print:hidden"
      >
        <div className="grid h-14 grid-cols-3">
          {LINKS.map((l) => {
            const active = pathname === l.href;
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                  active ? "text-[var(--accent)]" : "text-[var(--text-muted)]"
                }`}
              >
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {l.icon}
                </svg>
                {l.short}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
