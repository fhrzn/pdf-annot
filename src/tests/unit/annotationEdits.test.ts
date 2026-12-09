import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { Quad } from "mupdf";
import { addHighlightsFromSelection, removeHighlights, restoreHighlights, updateHighlightColor, updateHighlightNote } from "../../core/annotationEdits.js";
import { addHighlights } from "../../core/annotatePdf.js";
import { indexPathFor } from "../../core/annotationIndex.js";
import { findQuote } from "../../core/findQuote.js";
import { listAnnotations } from "../../core/listAnnotations.js";
import { openPdf } from "../../core/openPdf.js";
import { colorNameForHex, colorToHex, parseColor } from "../../shared/colors.js";
import type { PageQuad } from "../../shared/geometry.js";
import { makeRotatedPdfCopy, makeTempDirectoryWithPdfCopy } from "../testHelpers.js";

function findQuads(pdfPath: string, text: string, pageNumber: number, matchIndex = 0): Quad[] {
  const matches = findQuote(openPdf(pdfPath).pdf, text, pageNumber);
  return matches[matchIndex].quads;
}

function widenQuad(quad: Quad, leftBy: number, rightBy: number): PageQuad {
  return [quad[0] - leftBy, quad[1], quad[2] + rightBy, quad[3], quad[4] - leftBy, quad[5], quad[6] + rightBy, quad[7]];
}

function assertQuadsClose(actual: Quad[], expected: Quad[], tolerance = 0.5): void {
  assert.equal(actual.length, expected.length);
  actual.forEach((quad, quadIndex) => {
    quad.forEach((value, valueIndex) => {
      assert.ok(Math.abs(value - expected[quadIndex][valueIndex]) <= tolerance, `quad ${quadIndex} value ${valueIndex}: ${value} vs ${expected[quadIndex][valueIndex]}`);
    });
  });
}

// A PDF stores colors as 32-bit numbers, so the color read back is the 32-bit rounded one
const greenAsStoredInPdf = colorToHex(parseColor("green").map(Math.fround));

function request(parts: { pageNumber: number; text: string; quads: PageQuad[] }[], color = "green") {
  return { parts, color, note: "my note", author: "Test Reader" };
}

test("a highlight at the right place is added in place, with its author, color, note and id", async () => {
  const { directory, pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const originalBytes = fs.readFileSync(pdfCopyPath);
  const quads = findQuads(pdfCopyPath, "Interplay of Color", 1);

  const added = await addHighlightsFromSelection(pdfCopyPath, request([{ pageNumber: 1, text: "Interplay of Color", quads: quads as PageQuad[] }]));

  assert.equal(added.length, 1);
  const listed = listAnnotations(openPdf(pdfCopyPath).pdf);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, added[0].id);
  assert.notEqual(listed[0].id, "");
  assert.equal(listed[0].author, "Test Reader");
  assert.equal(listed[0].note, "my note");
  assert.equal(listed[0].text, "Interplay of Color");
  assert.equal(listed[0].color, greenAsStoredInPdf);

  const savedBytes = fs.readFileSync(pdfCopyPath);
  assert.deepEqual(savedBytes.subarray(0, originalBytes.length), originalBytes);
  assert.ok(savedBytes.length > originalBytes.length);
  assert.deepEqual(fs.readdirSync(directory).sort(), ["paper.pdf", "paper.pdf.annotations.json"]);
});

test("a selection that is a little too wide is moved onto the exact text", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const exactQuads = findQuads(pdfCopyPath, "Interplay of Color", 1);
  const tooWide = exactQuads.map((quad) => widenQuad(quad, 25, 25));

  await addHighlightsFromSelection(pdfCopyPath, request([{ pageNumber: 1, text: "Interplay of Color", quads: tooWide }]));

  const listed = listAnnotations(openPdf(pdfCopyPath).pdf);
  assert.equal(listed[0].text, "Interplay of Color");
});

test("when the text appears many times, the match nearest to the selection is used", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const fifthMatchQuads = findQuads(pdfCopyPath, "color", 1, 4);
  const shiftedLeft = fifthMatchQuads.map((quad) => widenQuad(quad, 6, -6));

  const added = await addHighlightsFromSelection(pdfCopyPath, request([{ pageNumber: 1, text: "color", quads: shiftedLeft }]));

  assertQuadsClose(added[0].quads, fifthMatchQuads);
  assert.equal(added[0].text.toLowerCase(), "color");
});

test("when the text is not on the page, the coordinates from the viewer are trusted", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const someQuads = findQuads(pdfCopyPath, "Interplay of Color", 1) as PageQuad[];

  const added = await addHighlightsFromSelection(pdfCopyPath, request([{ pageNumber: 1, text: "text that is not there", quads: someQuads }]));

  assert.equal(added.length, 1);
  assertQuadsClose(added[0].quads, someQuads as Quad[]);
});

test("on a rotated page the highlight still ends up on the selected text", async () => {
  const { directory } = makeTempDirectoryWithPdfCopy();
  for (const degrees of [90, 180, 270]) {
    const rotatedPath = makeRotatedPdfCopy(directory, degrees);
    const exactQuads = findQuads(rotatedPath, "Interplay of Color", 1);
    const corners = exactQuads.flatMap((quad) => [quad[0], quad[2], quad[4], quad[6]]);
    const verticalCorners = exactQuads.flatMap((quad) => [quad[1], quad[3], quad[5], quad[7]]);
    const [left, right] = [Math.min(...corners), Math.max(...corners)];
    const [top, bottom] = [Math.min(...verticalCorners), Math.max(...verticalCorners)];
    const rectangleLikeTheViewerSendsIt: PageQuad = [left, top, right, top, left, bottom, right, bottom];

    const added = await addHighlightsFromSelection(rotatedPath, request([{ pageNumber: 1, text: "Interplay of Color", quads: [rectangleLikeTheViewerSendsIt] }]));

    assert.equal(added[0].text, "Interplay of Color", `rotation ${degrees}`);
  }
});

test("a selection over two pages gives one highlight per page", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const firstPageQuads = findQuads(pdfCopyPath, "Interplay of Color", 1) as PageQuad[];
  const secondPageQuads = findQuads(pdfCopyPath, "color", 2) as PageQuad[];

  const added = await addHighlightsFromSelection(
    pdfCopyPath,
    request([
      { pageNumber: 1, text: "Interplay of Color", quads: firstPageQuads },
      { pageNumber: 2, text: "color", quads: secondPageQuads },
    ]),
  );

  assert.deepEqual(
    added.map((highlight) => highlight.pageNumber),
    [1, 2],
  );
  assert.equal(listAnnotations(openPdf(pdfCopyPath).pdf).length, 2);
});

test("a highlight can be removed and restored, and the earlier bytes of the file never change", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const quads = findQuads(pdfCopyPath, "Interplay of Color", 1) as PageQuad[];
  const added = await addHighlightsFromSelection(pdfCopyPath, request([{ pageNumber: 1, text: "Interplay of Color", quads }]));
  const bytesAfterAdd = fs.readFileSync(pdfCopyPath);

  const removed = await removeHighlights(pdfCopyPath, [{ id: added[0].id, pageNumber: 1 }]);
  assert.equal(removed.length, 1);
  assert.equal(removed[0].id, added[0].id);
  assert.equal(removed[0].text, "Interplay of Color");
  assert.equal(listAnnotations(openPdf(pdfCopyPath).pdf).length, 0);
  const bytesAfterRemove = fs.readFileSync(pdfCopyPath);
  assert.deepEqual(bytesAfterRemove.subarray(0, bytesAfterAdd.length), bytesAfterAdd);

  await restoreHighlights(pdfCopyPath, removed);
  const listed = listAnnotations(openPdf(pdfCopyPath).pdf);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, added[0].id);
  assert.equal(listed[0].note, "my note");
  assert.equal(listed[0].color, greenAsStoredInPdf);
  assert.equal(listed[0].text, "Interplay of Color");
});

test("removing an id that is not in the file removes nothing", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();

  const removed = await removeHighlights(pdfCopyPath, [{ id: "no-such-id", pageNumber: 1 }]);

  assert.deepEqual(removed, []);
});

test("an unknown color is rejected before anything is written", async () => {
  const { directory, pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const originalBytes = fs.readFileSync(pdfCopyPath);
  const quads = findQuads(pdfCopyPath, "Interplay of Color", 1) as PageQuad[];

  assert.throws(() => addHighlightsFromSelection(pdfCopyPath, request([{ pageNumber: 1, text: "Interplay of Color", quads }], "purple-ish")), /unknown color/);

  assert.deepEqual(fs.readFileSync(pdfCopyPath), originalBytes);
  assert.deepEqual(fs.readdirSync(directory), ["paper.pdf"]);
  assert.ok(path.basename(pdfCopyPath) === "paper.pdf");
});

test("a new highlight gets a creation and a modification date", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const quads = findQuads(pdfCopyPath, "Interplay of Color", 1) as PageQuad[];
  const timeBefore = Date.now() - 2000;

  await addHighlightsFromSelection(pdfCopyPath, request([{ pageNumber: 1, text: "Interplay of Color", quads }]));

  const [listed] = listAnnotations(openPdf(pdfCopyPath).pdf);
  assert.ok(new Date(listed.created).getTime() >= timeBefore);
  assert.ok(new Date(listed.modified).getTime() >= timeBefore);
  assert.equal(listed.quads.length, 1);
});

test("changing the note keeps the creation date and moves the modification date", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const quads = findQuads(pdfCopyPath, "Interplay of Color", 1) as PageQuad[];
  const added = await addHighlightsFromSelection(pdfCopyPath, request([{ pageNumber: 1, text: "Interplay of Color", quads }]));
  const longAgo = new Date("2020-01-01T10:00:00Z");
  await removeHighlights(pdfCopyPath, [{ id: added[0].id, pageNumber: 1 }]);
  await restoreHighlights(pdfCopyPath, [{ ...added[0], createdAt: longAgo, modifiedAt: longAgo }]);

  const updated = await updateHighlightNote(pdfCopyPath, { id: added[0].id, pageNumber: 1 }, "a better note");

  assert.equal(updated.length, 1);
  const [listed] = listAnnotations(openPdf(pdfCopyPath).pdf);
  assert.equal(listed.note, "a better note");
  assert.equal(listed.created, "2020-01-01T10:00:00.000Z");
  assert.ok(new Date(listed.modified).getTime() > longAgo.getTime());
});

test("updating the note of an id that is not in the file changes nothing", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();

  const updated = await updateHighlightNote(pdfCopyPath, { id: "no-such-id", pageNumber: 1 }, "x");

  assert.deepEqual(updated, []);
});

async function addHighlightWithoutId(pdfPath: string): Promise<void> {
  const quads = findQuads(pdfPath, "Interplay of Color", 1);
  const { pdf } = openPdf(pdfPath);
  const page = pdf.loadPage(0);
  const annotation = page.createAnnotation("Highlight");
  annotation.setQuadPoints(quads);
  annotation.setContents("from another tool");
  annotation.update();
  fs.writeFileSync(pdfPath, pdf.saveToBuffer("incremental").asUint8Array());
}

test("a highlight without an id is found by its page and position, and gets an id when restored", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  await addHighlightWithoutId(pdfCopyPath);
  const [listed] = listAnnotations(openPdf(pdfCopyPath).pdf);
  assert.equal(listed.id, "");
  const target = { id: "", pageNumber: 1, bounds: listed.bounds };

  const removed = await removeHighlights(pdfCopyPath, [target]);

  assert.equal(removed.length, 1);
  assert.equal(removed[0].note, "from another tool");
  assert.equal(listAnnotations(openPdf(pdfCopyPath).pdf).length, 0);

  const restored = await restoreHighlights(pdfCopyPath, removed);
  assert.notEqual(restored[0].id, "");
  assert.equal(listAnnotations(openPdf(pdfCopyPath).pdf)[0].id, restored[0].id);
});

test("a position that matches no highlight removes nothing", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  await addHighlightWithoutId(pdfCopyPath);

  const removed = await removeHighlights(pdfCopyPath, [{ id: "", pageNumber: 1, bounds: [0, 0, 5, 5] }]);

  assert.deepEqual(removed, []);
});

test("the annotation index file lists the newest annotations first and follows every edit", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const firstQuads = findQuads(pdfCopyPath, "Interplay of Color", 1) as PageQuad[];
  const secondQuads = findQuads(pdfCopyPath, "color", 1, 4) as PageQuad[];
  const first = await addHighlightsFromSelection(pdfCopyPath, request([{ pageNumber: 1, text: "Interplay of Color", quads: firstQuads }]));
  await removeHighlights(pdfCopyPath, [{ id: first[0].id, pageNumber: 1 }]);
  await restoreHighlights(pdfCopyPath, [{ ...first[0], createdAt: new Date("2020-01-01T10:00:00Z"), modifiedAt: new Date("2020-01-01T10:00:00Z") }]);
  await addHighlightsFromSelection(pdfCopyPath, request([{ pageNumber: 1, text: "color", quads: secondQuads }]));

  const index = JSON.parse(fs.readFileSync(indexPathFor(pdfCopyPath), "utf8"));

  assert.equal(index.pdf, "paper.pdf");
  assert.deepEqual(
    index.annotations.map((annotation: { text: string }) => annotation.text),
    ["color", "Interplay of Color"],
  );
  assert.equal(index.annotations[1].created, "2020-01-01T10:00:00.000Z");
  assert.equal(index.annotations[0].page, 1);
  assert.equal(index.annotations[0].note, "my note");
  assert.equal(index.annotations[0].author, "Test Reader");
  assert.ok(index.annotations[0].id !== "");
});

test("a highlight added by the command line also gets an id, dates and an index entry", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();

  await addHighlights({ inputPath: pdfCopyPath, inPlace: true, quote: "Interplay of Color", pageNumber: 1, note: "cli note", author: "claude", highlightAll: false });

  const [listed] = listAnnotations(openPdf(pdfCopyPath).pdf);
  assert.notEqual(listed.id, "");
  assert.notEqual(listed.created, "");
  const index = JSON.parse(fs.readFileSync(indexPathFor(pdfCopyPath), "utf8"));
  assert.equal(index.annotations[0].id, listed.id);
  assert.equal(index.annotations[0].author, "claude");
});

test("changing the color keeps the note and the creation date and moves the modification date", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const quads = findQuads(pdfCopyPath, "Interplay of Color", 1) as PageQuad[];
  const added = await addHighlightsFromSelection(pdfCopyPath, request([{ pageNumber: 1, text: "Interplay of Color", quads }], "yellow"));
  const longAgo = new Date("2020-01-01T10:00:00Z");
  await removeHighlights(pdfCopyPath, [{ id: added[0].id, pageNumber: 1 }]);
  await restoreHighlights(pdfCopyPath, [{ ...added[0], createdAt: longAgo, modifiedAt: longAgo }]);

  const updated = await updateHighlightColor(pdfCopyPath, { id: added[0].id, pageNumber: 1 }, "pink");

  assert.equal(updated.length, 1);
  const [listed] = listAnnotations(openPdf(pdfCopyPath).pdf);
  assert.equal(colorNameForHex(listed.color), "pink");
  assert.equal(listed.note, "my note");
  assert.equal(listed.created, "2020-01-01T10:00:00.000Z");
  assert.ok(new Date(listed.modified).getTime() > longAgo.getTime());
});

test("an unknown color is rejected when changing the color, and nothing is written", async () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const originalBytes = fs.readFileSync(pdfCopyPath);

  assert.throws(() => updateHighlightColor(pdfCopyPath, { id: "x", pageNumber: 1 }, "purple-ish"), /unknown color/);

  assert.deepEqual(fs.readFileSync(pdfCopyPath), originalBytes);
});
