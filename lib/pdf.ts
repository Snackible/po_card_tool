"use client";

import { toJpeg } from "html-to-image";
import { jsPDF } from "jspdf";

// Rasterises the A4 PO sheet and saves it as a PDF. A PO with more line items than fit on
// one sheet grows taller than A4; it's then continued onto extra pages.
export async function downloadPdf(node: HTMLElement, filename: string): Promise<void> {
  const dataUrl = await toJpeg(node, { quality: 0.95, backgroundColor: "#ffffff", pixelRatio: 2.5 });
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const imgH = (node.offsetHeight / node.offsetWidth) * pageW;

  let offset = 0;
  let first = true;
  while (offset < imgH - 0.5) {
    if (!first) pdf.addPage();
    pdf.addImage(dataUrl, "JPEG", 0, -offset, pageW, imgH, undefined, "FAST");
    offset += pageH;
    first = false;
  }
  pdf.save(filename);
}
