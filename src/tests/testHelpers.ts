import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as mupdf from "mupdf";
import type { PDFPage } from "mupdf";

const testPdfPath = path.resolve("src/tests/fixtures/126014744-fixture.pdf");

export function makeTempDirectoryWithPdfCopy(): { directory: string; pdfCopyPath: string } {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pdfannot-test-"));
  const pdfCopyPath = path.join(directory, "paper.pdf");
  fs.copyFileSync(testPdfPath, pdfCopyPath);
  return { directory, pdfCopyPath };
}

// A copy of the test PDF whose first page is turned, to test that coordinates still match on a rotated page
export function makeRotatedPdfCopy(directory: string, degrees: number): string {
  const pdf = mupdf.Document.openDocument(fs.readFileSync(testPdfPath), "application/pdf").asPDF()!;
  (pdf.loadPage(0) as PDFPage).getObject().put("Rotate", degrees);
  const rotatedPath = path.join(directory, `rotated-${degrees}.pdf`);
  fs.writeFileSync(rotatedPath, pdf.saveToBuffer("").asUint8Array());
  return rotatedPath;
}

// Makes a big copy of a PDF by adding a block of random bytes that nothing in the pages uses, so the file is large
// to move and read, while opening it costs about the same as opening the original
export function makePaddedPdf(inputPath: string, outputPath: string, extraMegabytes: number): void {
  const pdf = mupdf.Document.openDocument(fs.readFileSync(inputPath), "application/pdf").asPDF()!;
  const paddingStream = pdf.addRawStream(crypto.randomBytes(extraMegabytes * 1024 * 1024), pdf.newDictionary());
  pdf.getTrailer().get("Root").put("PdfannotTestPadding", paddingStream);
  fs.writeFileSync(outputPath, pdf.saveToBuffer("").asUint8Array());
}
