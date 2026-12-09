import assert from "node:assert/strict";
import { test } from "node:test";
import { findQuote } from "../../core/findQuote.js";
import { openPdf } from "../../core/openPdf.js";
import { makeTempDirectoryWithPdfCopy } from "../testHelpers.js";

const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
const { pdf } = openPdf(pdfCopyPath);

test("finds 16 matches of color on page 1, whatever the case", () => {
  assert.equal(findQuote(pdf, "color", 1).length, 16);
  assert.equal(findQuote(pdf, "Color", 1).length, 16);
  assert.equal(findQuote(pdf, "COLOR", 1).length, 16);
});

test("finds 214 matches of color across all 19 pages", () => {
  assert.equal(pdf.countPages(), 19);
  assert.equal(findQuote(pdf, "color").length, 214);
});

test("returns no matches for text that is not in the document", () => {
  assert.equal(findQuote(pdf, "zzqqxx").length, 0);
});

test("rejects a page number outside the document", () => {
  assert.throws(() => findQuote(pdf, "color", 99), /page 99 does not exist, the document has 19 pages/);
  assert.throws(() => findQuote(pdf, "color", 0), /page 0 does not exist/);
});
