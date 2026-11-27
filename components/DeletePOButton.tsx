"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

// Two-step inline delete: the first tap arms it ("Delete PO/07?"), the second confirms.
// It disarms itself after a few seconds, so a stray tap can't delete anything.
export default function DeletePOButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);

  async function handleDelete() {
    setBusy(true);
    try {
      await fetch(`/api/pos/${id}`, { method: "DELETE" });
      router.refresh();
    } finally {
      setBusy(false);
      setArmed(false);
    }
  }

  if (!armed) {
    return (
      <button type="button" onClick={() => setArmed(true)} className="text-[var(--text-faint)] hover:text-[var(--danger)]">
        Delete
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={handleDelete}
        disabled={busy}
        aria-label={`Confirm delete ${name}`}
        className="rounded-full bg-[var(--danger)] px-2.5 py-0.5 whitespace-nowrap text-white disabled:opacity-50"
      >
        {busy ? "Deleting…" : "Delete?"}
      </button>
      <button type="button" onClick={() => setArmed(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]">
        Keep
      </button>
    </span>
  );
}
