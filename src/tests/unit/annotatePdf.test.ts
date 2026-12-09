import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { addHighlights } from "../../core/annotatePdf.js";
import { listAnnotations } from "../../core/listAnnotations.js";
import { openPdf } from "../../core/openPdf.js";
import { makeTempDirectoryWithPdfCopy } from "../testHelpers.js";

function baseOptions(directory: string, inputPath: string) {
  return {
    inputPath,
    outputPath: path.join(directory, "annotated.pdf"),
    quote: "color",
    note: "color term",
    author: "claude",
    highlightAll: false,
  };
}

test("--all highlights all 214 matches and every highlight reads back as color", async () => {
  const { directory, pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const options = { ...baseOptions(directory, pdfCopyPath), highlightAll: true };

  const addedCount = await addHighlights(options);
  assert.equal(addedCount, 214);

  const { pdf } = openPdf(options.outputPath);
  const annotationInfos = listAnnotations(pdf);
  assert.equal(annotationInfos.length, 214);
  for (const info of annotationInfos) {
    assert.equal(info.type, "Highlight");
    assert.equal(info.author, "claude");
    assert.equal(info.note, "color term");
    assert.equal(info.text.toLowerCase(), "color");
  }
});

test("keeps the original bytes as a prefix and never touches the input file", async () => {
  const { directory, pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const originalBytes = fs.readFileSync(pdfCopyPath);
  const options = { ...baseOptions(directory, pdfCopyPath), highlightAll: true };

  await addHighlights(options);

  assert.deepEqual(fs.readFileSync(pdfCopyPath), originalBytes);
  const savedBytes = fs.readFileSync(options.outputPath);
  assert.ok(savedBytes.length > originalBytes.length);
  assert.deepEqual(savedBytes.subarray(0, originalBytes.length), originalBytes);
});

test("--page limits the highlights to that page", async () => {
  const { directory, pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const options = { ...baseOptions(directory, pdfCopyPath), highlightAll: true, pageNumber: 1 };

  assert.equal(await addHighlights(options), 16);
  const annotationInfos = listAnnotations(openPdf(options.outputPath).pdf);
  assert.ok(annotationInfos.every((info) => info.pageNumber === 1));
});

test("a quote with one match needs no --all and reads back exactly", async () => {
  const { directory, pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const options = { ...baseOptions(directory, pdfCopyPath), quote: "Interplay of Color", pageNumber: 1 };

  assert.equal(await addHighlights(options), 1);
  const annotationInfos = listAnnotations(openPdf(options.outputPath).pdf);
  assert.equal(annotationInfos.length, 1);
  assert.equal(annotationInfos[0].text, "Interplay of Color");
});

test("an ambiguous quote without --all reports the count and writes nothing", async () => {
  const { directory, pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const options = baseOptions(directory, pdfCopyPath);

  await assert.rejects(addHighlights(options), /matches 214 times/);
  assert.equal(fs.existsSync(options.outputPath), false);
});

test("--match picks the n-th match, and rejects a number that is too big", async () => {
  const { directory, pdfCopyPath } = makeTempDirectoryWithPdfCopy();

  const secondMatch = { ...baseOptions(directory, pdfCopyPath), matchNumber: 2 };
  assert.equal(await addHighlights(secondMatch), 1);

  const tooBig = { ...baseOptions(directory, pdfCopyPath), matchNumber: 999 };
  await assert.rejects(addHighlights(tooBig), /--match 999 is out of range, found 214 matches/);
});

test("a quote that is not found reports it and writes nothing", async () => {
  const { directory, pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const options = { ...baseOptions(directory, pdfCopyPath), quote: "zzqqxx" };

  await assert.rejects(addHighlights(options), /"zzqqxx" was not found/);
  assert.equal(fs.existsSync(options.outputPath), false);
});

test("refuses to write over the input file", async () => {
  const { directory, pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const options = { ...baseOptions(directory, pdfCopyPath), outputPath: pdfCopyPath, highlightAll: true };

  await assert.rejects(addHighlights(options), /--output must be a different file/);
});
