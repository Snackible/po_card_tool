import Link from "next/link";

export default function NotFound() {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <p className="font-mono text-sm text-[var(--text-faint)]">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">This page doesn’t exist</h1>
      <p className="mt-2 text-sm text-[var(--text-muted)]">
        The link may be out of date, or the PO it pointed to was deleted.
      </p>
      <div className="mt-6 flex gap-2">
        <Link href="/" className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]">
          Create a PO
        </Link>
        <Link
          href="/saved"
          className="rounded-full border border-[var(--input-border)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--panel-bg)]"
        >
          Saved POs
        </Link>
      </div>
    </section>
  );
}
