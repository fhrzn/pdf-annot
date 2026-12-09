import * as mupdf from "mupdf";
import { loadPageByNumber } from "./openPdf.js";

export function getPageText(pdf: mupdf.PDFDocument, pageNumber: number): string {
  const page = loadPageByNumber(pdf, pageNumber);
  return page.toStructuredText("").asText();
}

export function renderPagePng(pdf: mupdf.PDFDocument, pageNumber: number, scale: number): Uint8Array {
  const page = loadPageByNumber(pdf, pageNumber);
  const pixmap = page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false);
  return pixmap.asPNG();
}
