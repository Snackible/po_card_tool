import { createSign } from "node:crypto";

// Minimal Google Sheets access via a service account (JWT bearer flow) — avoids pulling in
// the googleapis package. Credentials come from env vars (see README). Read + write: vendors
// and products added or edited in the app are written back to the sheet.
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";

let cached: { token: string; expires: number } | null = null;

export const isSheetsConfigured = Boolean(
  process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY && process.env.GOOGLE_SHEET_ID
);

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function accessToken(): Promise<string> {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL!;
  // Vercel stores the key with literal "\n"; .env files may keep real newlines.
  const key = process.env.GOOGLE_PRIVATE_KEY!.replace(/\\n/g, "\n");
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({ iss: email, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const assertion = `${header}.${claims}.${b64url(signer.sign(key))}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!res.ok) throw new Error(`Google auth failed (${res.status})`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

async function sheetsRequest<T>(path: string, init?: { method: string; body: unknown }): Promise<T> {
  const id = process.env.GOOGLE_SHEET_ID!;
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}${path}`, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${await accessToken()}`, ...(init ? { "Content-Type": "application/json" } : {}) },
    body: init ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Google Sheets request failed (${res.status}) ${detail.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}
const sheetsGet = <T,>(path: string) => sheetsRequest<T>(path);

const quoteTab = (title: string) => `'${title.replace(/'/g, "''")}'`;

/** Inserts `count` empty rows before 1-based row `beforeRow` in the given tab. */
export async function insertRows(sheetId: number, beforeRow: number, count: number): Promise<void> {
  await sheetsRequest(":batchUpdate", {
    method: "POST",
    body: {
      requests: [
        {
          insertDimension: {
            range: { sheetId, dimension: "ROWS", startIndex: beforeRow - 1, endIndex: beforeRow - 1 + count },
            inheritFromBefore: beforeRow > 1,
          },
        },
      ],
    },
  });
}

/** Writes a block of rows starting at column A of 1-based row `startRow` (values typed as if entered by hand). */
export async function writeRows(title: string, startRow: number, rows: (string | number)[][]): Promise<void> {
  const range = encodeURIComponent(`${quoteTab(title)}!A${startRow}`);
  await sheetsRequest(`/values/${range}?valueInputOption=USER_ENTERED`, { method: "PUT", body: { values: rows } });
}

export async function listTabs(): Promise<{ sheetId: number; title: string; rows: number; cols: number }[]> {
  const meta = await sheetsGet<{
    sheets: { properties: { sheetId: number; title: string; gridProperties: { rowCount: number; columnCount: number } } }[];
  }>("?fields=sheets.properties");
  return meta.sheets.map((s) => ({
    sheetId: s.properties.sheetId,
    title: s.properties.title,
    rows: s.properties.gridProperties.rowCount,
    cols: s.properties.gridProperties.columnCount,
  }));
}

/** Cell values of a tab, row by row: what you see in the sheet, or with "FORMULA" the formulas behind it. */
export async function readTab(title: string, render: "FORMATTED_VALUE" | "FORMULA" = "FORMATTED_VALUE"): Promise<string[][]> {
  const range = encodeURIComponent(quoteTab(title));
  const data = await sheetsGet<{ values?: string[][] }>(`/values/${range}?valueRenderOption=${render}`);
  return data.values ?? [];
}

/** Column letters for a 0-based column index (0 -> A, 26 -> AA). */
function colLetter(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Overwrites individual cells (1-based row, 0-based column) in one request. */
export async function updateCells(title: string, cells: { row: number; col: number; value: string | number }[]): Promise<void> {
  if (!cells.length) return;
  await sheetsRequest("/values:batchUpdate", {
    method: "POST",
    body: {
      valueInputOption: "USER_ENTERED",
      data: cells.map((c) => ({ range: `${quoteTab(title)}!${colLetter(c.col)}${c.row}`, values: [[c.value]] })),
    },
  });
}
