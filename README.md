## PO Card Generator

Internal tool to build, save and download purchase orders as PDF, laid out like the
Light Saber Food Ventures PO template (green headers, as in the original). The app itself uses an orange theme.

- **Create PO** — pick a vendor, ship-to address and products; set quantities. A live A4
  preview updates as you type. Every number has − / + buttons (GST steps through 0/5/12/18/28%).
  New lines start at quantity 1; GST comes from the sheet (a typed line takes the vendor's most
  common rate, else 5%). Subtotal, GST per line, round-off (nearest rupee, halves rounded down)
  and Total Net are calculated automatically. Switching vendor drops or re-prices the previous
  vendor's items, with Undo.
- **PO numbers** follow `PO/<running no>/<Mon>/<FY>`, e.g. `PO/07/Nov/26-27`. The running
  number restarts each month and is suggested automatically (it can be overridden).
- **Save & download PDF** saves the PO and downloads it as `<vendor label> - PO07Nov26-27.pdf`.
- **Saved POs** — search, filter by date, re-download, edit, duplicate or delete.
- **Vendors & Products** — vendors (each can have several addresses) and their products are
  read live from the "Snackible Master Vendor 2025" tab of the vendor Google Sheet (cached for
  5 minutes, never copied into the database). Vendors and products added in the app are written
  back to that tab as new rows (next Sr No and SUP code), so the sheet stays the one vendor
  master. Existing vendors (name, POC, email, addresses, phone, GST no.) and products (name,
  category, rate, GST) can be edited in the app too: saving updates only the changed cells on
  every row they appear in, and keeps "Final rate" formulas such as `=K20*1.18` in step with
  the GST. Ship-to addresses and company defaults are stored in MongoDB. The service account
  needs Editor access to the sheet.
- **Storage** — saved POs are kept in MongoDB compressed (Brotli): the list fields (number,
  date, vendor, total…) stay readable for search, the full PO is one compressed field. POs
  saved before compression are converted automatically the first time the app reads them.

### Local development

```bash
npm install
npm run dev
```

Configuration goes in `.env.local` (never committed):

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB Atlas connection string. Without it, data is stored as JSON under `data/`. |
| `MONGODB_DB_NAME` | Database name (default `po_card_ops`). |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` | Service account with read access to the vendor sheet. |
| `GOOGLE_SHEET_ID`, `GOOGLE_SHEET_GID` | The vendor sheet and the tab to read (default tab id `1214050840`). |

On first run the masters are seeded from `data/seed-masters.json` if it exists. That file,
saved POs and anything under `data/` that holds vendor details are gitignored, because this
repository is public.

### Deploying to Vercel

Import the repo into Vercel and add the same environment variables in the project settings.
