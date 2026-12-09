import fs from "node:fs";
import * as mupdf from "mupdf";

export type OpenedPdf = {
  pdf: mupdf.PDFDocument;
  originalBytes: Uint8Array;
};

export function openPdfFromBytes(bytes: Uint8Array, nameForErrors: string): OpenedPdf {
  const document = mupdf.Document.openDocument(bytes, "application/pdf");
  const pdf = document.asPDF();
  if (pdf === null) {
    throw new Error(`${nameForErrors} is not a PDF file`);
  }
  return { pdf, originalBytes: bytes };
}

export function openPdf(filePath: string): OpenedPdf {
  return openPdfFromBytes(fs.readFileSync(filePath), filePath);
}

export function loadPageByNumber(pdf: mupdf.PDFDocument, pageNumber: number): mupdf.PDFPage {
  const pageCount = pdf.countPages();
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pageCount) {
    throw new Error(`page ${pageNumber} does not exist, the document has ${pageCount} pages`);
  }
  return pdf.loadPage(pageNumber - 1);
}
