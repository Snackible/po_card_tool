import POBuilder from "@/components/POBuilder";
import { getAllMasters, getPO, nextSequence } from "@/lib/storage";
import { todayIST } from "@/lib/po";
import { randomUUID } from "node:crypto";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ from?: string; edit?: string }> }) {
  const { from, edit } = await searchParams;
  const sourceId = edit ?? from;
  const [{ masters }, source, sequence] = await Promise.all([
    getAllMasters(),
    sourceId ? getPO(sourceId) : Promise.resolve(null),
    nextSequence(todayIST()),
  ]);
  const editId = edit && source ? edit : null;

  // A new key on every visit gives a fresh form — otherwise going back to "/" after saving
  // (via the nav) could keep showing the PO that was just saved, with its number.
  return (
    <POBuilder
      key={randomUUID()}
      masters={masters}
      initialPO={source}
      editId={editId}
      suggestedSequence={sequence}
    />
  );
}
