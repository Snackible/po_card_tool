export default function Loading() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Loading">
      <div className="mb-3 h-5 w-20 rounded-full bg-[var(--panel-border)]" />
      <div className="mb-2 h-8 w-64 max-w-full rounded-lg bg-[var(--panel-border)]" />
      <div className="mb-7 h-4 w-40 rounded-md bg-[var(--panel-border)]" />
      <div className="space-y-3 rounded-xl border border-[var(--panel-border)] bg-[var(--panel-bg)] p-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-2 border-b border-[var(--panel-border)] pb-3 last:border-0 last:pb-0">
            <div className="h-4 w-48 max-w-full rounded-md bg-[var(--panel-border)]" />
            <div className="h-3 w-72 max-w-full rounded-md bg-[var(--panel-border)]/70" />
          </div>
        ))}
      </div>
    </div>
  );
}
