import * as mupdf from "mupdf";
import { loadPageByNumber } from "./openPdf.js";
import type { QuoteMatch } from "./types.js";

export function findQuote(pdf: mupdf.PDFDocument, quote: string, pageNumber?: number): QuoteMatch[] {
  const pageNumbersToSearch: number[] = [];
  if (pageNumber === undefined) {
    for (let number = 1; number <= pdf.countPages(); number++) {
      pageNumbersToSearch.push(number);
    }
  } else {
    pageNumbersToSearch.push(pageNumber);
  }

  const matches: QuoteMatch[] = [];
  for (const number of pageNumbersToSearch) {
    const page = loadPageByNumber(pdf, number);
    const quadsPerMatch = page.search(quote, "ignore-case");
    for (const quads of quadsPerMatch) {
      matches.push({ pageNumber: number, quads });
    }
  }
  return matches;
}
