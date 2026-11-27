import Link from "next/link";
import { listPOs } from "@/lib/storage";
import SavedPOList, { type SavedPOView } from "@/components/SavedPOList";
import { longDate } from "@/lib/po";

export const dynamic = "force-dynamic";

export default async function SavedPOsPage() {
  const pos = await listPOs();
  const views: SavedPOView[] = pos.map((po) => ({
    ...po,
    poDateLabel: longDate(po.poDate),
    savedLabel: new Date(po.updatedAt ?? po.createdAt).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    }),
  }));

  return (
    <div>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-4xl">Saved POs</h1>
      <p className="mb-7 text-sm text-[var(--text-muted)]">
        {pos.length > 0 ? `${pos.length} purchase order${pos.length === 1 ? "" : "s"} saved` : "Purchase orders you save will show up here."}
      </p>
      {pos.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--panel-border)] bg-[var(--panel-bg)] px-6 py-16 text-center">
          <p className="text-sm text-[var(--text-secondary)]">No purchase orders saved yet.</p>
          <Link
            href="/"
            className="rounded-full bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
          >
            Create your first PO
          </Link>
        </div>
      ) : (
        <SavedPOList pos={views} />
      )}
    </div>
  );
}
