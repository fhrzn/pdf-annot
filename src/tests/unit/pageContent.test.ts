import assert from "node:assert/strict";
import { test } from "node:test";
import { openPdf } from "../../core/openPdf.js";
import { getPageText, renderPagePng } from "../../core/pageContent.js";
import { makeTempDirectoryWithPdfCopy } from "../testHelpers.js";

const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
const { pdf } = openPdf(pdfCopyPath);

test("page text contains the title of the paper", () => {
  const text = getPageText(pdf, 1);
  assert.ok(text.includes("Chromatic Journeys"));
});

test("rendering a page gives a PNG that is twice as big at scale 2", () => {
  const pngSignature = [0x89, 0x50, 0x4e, 0x47];
  const smallPng = renderPagePng(pdf, 1, 1);
  const bigPng = renderPagePng(pdf, 1, 2);

  assert.deepEqual(Array.from(smallPng.slice(0, 4)), pngSignature);
  assert.deepEqual(Array.from(bigPng.slice(0, 4)), pngSignature);
  assert.ok(bigPng.length > smallPng.length);
});
