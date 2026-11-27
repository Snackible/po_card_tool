import type { CSSProperties, Ref } from "react";
import type { PODraft } from "@/lib/types";
import {
  computeTotals,
  formatMoney,
  formatPONumber,
  formatRoundOff,
  lineAmount,
  lineGst,
  longDate,
  shortDate,
} from "@/lib/po";

// The PO is a fixed A4 sheet (794 x 1123 CSS px at 96dpi) drawn with plain inline
// styles, so it renders identically on screen, in dark mode, and when rasterised into
// the PDF. Layout and green header fills mirror the Excel-made sample PO.
export const PAGE_W = 794;
export const PAGE_H = 1123;

const FILL = "#C6E0B4"; // same green as the original Excel PO; the app around it is orange
const LINE = "1px solid #1f1f1f";
const SANS = "Calibri, Carlito, 'Segoe UI', Arial, sans-serif";
const ARIAL = "Arial, Helvetica, sans-serif";

// Seven-column grid shared by every full-width table (sums to 730px content width).
const COLS = [100, 95, 151, 88, 92, 84, 120];
const LEFT_W = COLS[0] + COLS[1] + COLS[2];
const RIGHT_W = COLS[4] + COLS[5] + COLS[6];

const cell: CSSProperties = { border: LINE, padding: "2px 4px", verticalAlign: "top" };
const head: CSSProperties = {
  ...cell,
  background: FILL,
  fontFamily: SANS,
  fontWeight: 700,
  fontSize: 10,
  textTransform: "uppercase",
  verticalAlign: "middle",
};
const label: CSSProperties = { ...cell, fontFamily: SANS, fontSize: 10, width: undefined };
const value: CSSProperties = { ...cell, fontFamily: ARIAL, fontSize: 11 };

function Colgroup({ widths }: { widths: number[] }) {
  return (
    <colgroup>
      {widths.map((w, i) => (
        <col key={i} style={{ width: w }} />
      ))}
    </colgroup>
  );
}

const tableStyle: CSSProperties = { borderCollapse: "collapse", tableLayout: "fixed", width: "100%" };

function Multiline({ text }: { text: string }) {
  return <span style={{ whiteSpace: "pre-line" }}>{text}</span>;
}

export default function POPreview({ po, ref }: { po: PODraft; ref?: Ref<HTMLDivElement> }) {
  const totals = computeTotals(po.lines);
  const poNumber = formatPONumber(po.sequence, po.poDate);
  const qtyUnit = po.qtyUnit.trim();

  return (
    <div
      ref={ref}
      style={{
        width: PAGE_W,
        minHeight: PAGE_H,
        background: "#ffffff",
        color: "#000000",
        padding: "56px 32px 40px",
        boxSizing: "border-box",
        fontFamily: ARIAL,
        lineHeight: 1.25,
      }}
    >
      {/* Header: company name + PURCHASE ORDER title */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div
          style={{
            width: LEFT_W,
            border: LINE,
            background: FILL,
            textAlign: "center",
            fontFamily: SANS,
            fontWeight: 700,
            fontSize: 19,
            lineHeight: 1.55,
            padding: "3px 6px",
            boxSizing: "border-box",
            minHeight: 66,
          }}
        >
          <Multiline text={po.headerName || " "} />
        </div>
        <div style={{ width: RIGHT_W }}>
          <div
            style={{
              border: LINE,
              background: FILL,
              textAlign: "center",
              fontFamily: ARIAL,
              fontWeight: 700,
              fontSize: 22,
              padding: "3px 0",
            }}
          >
            PURCHASE ORDER
          </div>
          <div style={{ borderLeft: LINE, borderRight: LINE, height: 32 }} />
          <table style={tableStyle}>
            <Colgroup widths={[COLS[4] + COLS[5], COLS[6]]} />
            <tbody>
              <tr>
                <td style={{ ...head, textAlign: "center", fontSize: 9 }}>PO Number</td>
                <td style={{ ...head, textAlign: "center", fontSize: 9 }}>PO Date</td>
              </tr>
              <tr>
                <td style={{ ...value, textAlign: "center" }}>{poNumber}</td>
                <td style={{ ...value, textAlign: "center" }}>{longDate(po.poDate)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Vendor / Ship to */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginTop: 20 }}>
        <table style={{ ...tableStyle, width: LEFT_W }}>
          <Colgroup widths={[COLS[0], COLS[1] + COLS[2]]} />
          <tbody>
            <tr>
              <td colSpan={2} style={{ ...head, textAlign: "center", fontSize: 9 }}>
                Vendor
              </td>
            </tr>
            <tr>
              <td style={label}>Name</td>
              <td style={{ ...value, fontFamily: SANS, fontSize: 10 }}>{po.vendor.name}</td>
            </tr>
            <tr>
              <td style={label}>Company Name</td>
              <td style={{ ...value, fontFamily: SANS, fontSize: 10 }}>{po.vendor.companyName}</td>
            </tr>
            <tr>
              <td style={{ ...label, height: 56 }}>Street Address</td>
              <td style={{ ...value, fontFamily: SANS, fontSize: 10 }}>
                <Multiline text={po.vendor.address} />
              </td>
            </tr>
            <tr>
              <td style={label}>City</td>
              <td style={{ ...value, fontFamily: SANS, fontSize: 10 }}>{po.vendor.city}</td>
            </tr>
            <tr>
              <td style={label}>Phone</td>
              <td style={{ ...value, fontFamily: SANS, fontSize: 10 }}>{po.vendor.phone}</td>
            </tr>
            <tr>
              <td style={label}>Email</td>
              <td style={{ ...value, color: "#1155cc", textDecoration: po.vendor.email ? "underline" : undefined }}>
                {po.vendor.email}
              </td>
            </tr>
            <tr>
              <td style={label}>GST No.</td>
              <td style={value}>{po.vendor.gstNo}</td>
            </tr>
          </tbody>
        </table>

        <div style={{ width: RIGHT_W }}>
          <table style={tableStyle}>
            <Colgroup widths={[COLS[4], COLS[5] + COLS[6]]} />
            <tbody>
              <tr>
                <td colSpan={2} style={{ ...head, textAlign: "center", fontSize: 9 }}>
                  Ship To
                </td>
              </tr>
              <tr>
                <td style={{ ...label, verticalAlign: "bottom", height: 34 }}>Company Name</td>
                <td style={{ ...value, fontFamily: SANS, fontSize: 9.5, fontWeight: 700, verticalAlign: "middle" }}>
                  {po.shipTo.companyName}
                </td>
              </tr>
              <tr>
                <td style={{ ...label, verticalAlign: "bottom" }}>Street Address</td>
                <td style={value}>
                  <Multiline text={po.shipTo.address} />
                </td>
              </tr>
              <tr>
                <td style={label}>City</td>
                <td style={value}>{po.shipTo.city}</td>
              </tr>
              <tr>
                <td style={label}>Phone</td>
                <td style={{ ...value, fontFamily: SANS, fontSize: 10 }}>{po.shipTo.phone}</td>
              </tr>
              <tr>
                <td style={label}>GST No.</td>
                <td style={value}>{po.shipTo.gstNo}</td>
              </tr>
            </tbody>
          </table>
          <table style={{ ...tableStyle, marginTop: 18 }}>
            <Colgroup widths={[COLS[4], COLS[5] + COLS[6]]} />
            <tbody>
              <tr>
                <td colSpan={2} style={{ ...head, textAlign: "center", fontSize: 9 }}>
                  Deliver To
                </td>
              </tr>
              <tr>
                <td style={label}>Name</td>
                <td style={value}>{po.deliverTo}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* PO summary strip */}
      <table style={{ ...tableStyle, marginTop: 20 }}>
        <Colgroup widths={[COLS[0] + COLS[1], COLS[2], COLS[3], COLS[4], COLS[5], COLS[6]]} />
        <tbody>
          <tr>
            {["PO Number", "Buyer", "Date", "Vendor No.", "Payment Terms", "Ship via"].map((h, i) => (
              <td
                key={h}
                style={{ ...head, textTransform: "none", textAlign: i === 0 || i >= 4 ? "center" : "left" }}
              >
                {h}
              </td>
            ))}
          </tr>
          <tr>
            <td style={{ ...value, textAlign: "center" }}>{poNumber}</td>
            <td style={value}>{po.buyer}</td>
            <td style={{ ...value, fontFamily: SANS, fontSize: 10, textAlign: "center", verticalAlign: "middle" }}>
              {shortDate(po.poDate)}
            </td>
            <td style={{ ...value, textAlign: "center" }}>{po.vendorNo}</td>
            <td style={{ ...value, textAlign: "center" }}>{po.paymentTerms}</td>
            <td style={{ ...value, textAlign: "center" }}>{po.shipVia}</td>
          </tr>
        </tbody>
      </table>

      {/* Line items */}
      <table style={{ ...tableStyle, marginTop: 20 }}>
        <Colgroup widths={[COLS[0], COLS[1] + COLS[2] + COLS[3], COLS[4], COLS[5], COLS[6]]} />
        <tbody>
          <tr>
            <td style={head}>Sr No</td>
            <td style={head}>Description</td>
            <td style={{ ...head, textAlign: "center" }}>{qtyUnit ? `Qty(${qtyUnit})` : "Qty"}</td>
            <td style={{ ...head, textAlign: "center" }}>Unit Price</td>
            <td style={{ ...head, textAlign: "center" }}>Amount</td>
          </tr>
          {po.lines.map((line, i) => (
            <tr key={line.key}>
              <td style={{ ...value, textAlign: "center", fontSize: 12 }}>{i + 1}</td>
              <td style={{ ...value, textAlign: "center", fontSize: 12, lineHeight: 1.6 }}>
                {line.description}
                <br />
                GST @ {Number(line.gstPercent.toFixed(2))}%
              </td>
              <td style={{ ...value, textAlign: "center", fontSize: 12 }}>{line.quantity}</td>
              <td style={{ ...value, textAlign: "right", fontSize: 12 }}>{line.unitPrice}</td>
              <td style={{ ...value, textAlign: "right", fontSize: 12, lineHeight: 1.6 }}>
                {formatMoney(lineAmount(line))}
                <br />
                {formatMoney(lineGst(line))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals */}
      <table style={tableStyle}>
        <Colgroup widths={[COLS[0], COLS[1] + COLS[2] + COLS[3], COLS[4] + COLS[5], COLS[6]]} />
        <tbody>
          {(
            [
              ["Subtotal", formatMoney(totals.subtotal), 12],
              ["GST", formatMoney(totals.gst), 12],
              ["Round Off", formatRoundOff(totals.roundOff), 15],
            ] as const
          ).map(([name, amount, size]) => (
            <tr key={name}>
              <td style={{ ...cell, borderTop: "none", height: 18 }} />
              <td style={{ ...cell, borderTop: "none" }} />
              <td style={{ ...value, borderTop: "none", fontSize: 12, verticalAlign: "bottom" }}>{name}</td>
              <td style={{ ...value, borderTop: "none", fontSize: size, fontWeight: 700, textAlign: "right" }}>
                {amount}
              </td>
            </tr>
          ))}
          <tr>
            <td colSpan={2} style={{ ...cell, borderRight: "none" }} />
            <td style={{ ...value, background: FILL, fontWeight: 700, fontSize: 15 }}>TOTAL NET</td>
            <td style={{ ...value, background: FILL, fontWeight: 700, fontSize: 14, textAlign: "right" }}>
              {formatMoney(totals.totalNet)}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
