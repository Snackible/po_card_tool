import MastersEditor from "@/components/MastersEditor";
import { getMasters } from "@/lib/storage";
import { getSheetMasters } from "@/lib/sheetMasters";

export const dynamic = "force-dynamic";

export default async function MastersPage() {
  const [own, sheet] = await Promise.all([getMasters(), getSheetMasters()]);
  return (
    <div>
      <h1 className="mb-3 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">Vendors &amp; Products</h1>
      <MastersEditor
        initial={own}
        sheetVendors={sheet?.vendors ?? []}
        sheetProducts={sheet?.products ?? []}
        sheetInfo={
          sheet
            ? { fetchedAt: sheet.fetchedAt, tabTitle: sheet.tabTitle, vendorCount: sheet.vendors.length, productCount: sheet.products.length }
            : null
        }
        sheetId={process.env.GOOGLE_SHEET_ID ?? null}
      />
    </div>
  );
}
