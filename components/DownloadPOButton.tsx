"use client";

import { useEffect, useRef, useState } from "react";
import type { PORecord } from "@/lib/types";
import { poFileName } from "@/lib/po";
import { downloadPdf } from "@/lib/pdf";
import POPreview from "./POPreview";

// Saved POs store only their data; the PDF is redrawn off-screen each time it's downloaded.
export default function DownloadPOButton({ id }: { id: string }) {
  const [po, setPo] = useState<PORecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);

  async function handleDownload() {
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/pos/${id}`);
      if (!res.ok) throw new Error();
      setPo((await res.json()) as PORecord);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!po) return;
    let cancelled = false;
    (async () => {
      try {
        await new Promise((r) => setTimeout(r, 50));
        if (cancelled || !sheetRef.current) return;
        await downloadPdf(sheetRef.current, poFileName(po.fileLabel, po.sequence, po.poDate));
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) {
          setPo(null);
          setBusy(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [po]);

  return (
    <>
      <button
        type="button"
        onClick={handleDownload}
        disabled={busy}
        className="text-[var(--accent)] hover:text-[var(--accent-hover)] disabled:opacity-50"
      >
        {busy ? "Preparing…" : failed ? "Retry PDF" : "PDF"}
      </button>
      {po && (
        <div style={{ position: "fixed", left: -10000, top: 0 }} aria-hidden>
          <POPreview po={po} ref={sheetRef} />
        </div>
      )}
    </>
  );
}
