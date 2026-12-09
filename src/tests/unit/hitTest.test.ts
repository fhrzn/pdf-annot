import assert from "node:assert/strict";
import { test } from "node:test";
import type { AnnotationInfo } from "../../shared/annotationInfo.js";
import { findHighlightAt } from "../../shared/hitTest.js";

function makeItem(id: string, pageNumber: number, quads: number[][], type = "Highlight"): AnnotationInfo {
  return { id, pageNumber, type, author: "", note: "", text: "", color: "", bounds: [0, 0, 0, 0], quads, created: "", modified: "" };
}

const twoLineHighlight = makeItem("two-lines", 1, [
  [100, 100, 300, 100, 100, 112, 300, 112],
  [50, 114, 150, 114, 50, 126, 150, 126],
]);

test("a point inside any line of a highlight finds it", () => {
  assert.equal(findHighlightAt([twoLineHighlight], 1, 200, 106)?.id, "two-lines");
  assert.equal(findHighlightAt([twoLineHighlight], 1, 60, 120)?.id, "two-lines");
});

test("a point between the lines or outside finds nothing", () => {
  assert.equal(findHighlightAt([twoLineHighlight], 1, 250, 120), undefined);
  assert.equal(findHighlightAt([twoLineHighlight], 1, 500, 500), undefined);
});

test("a highlight on another page is not found", () => {
  assert.equal(findHighlightAt([twoLineHighlight], 2, 200, 106), undefined);
});

test("annotations that are not highlights are ignored", () => {
  const underline = makeItem("underline", 1, [[100, 100, 300, 100, 100, 112, 300, 112]], "Underline");
  assert.equal(findHighlightAt([underline], 1, 200, 106), undefined);
});

test("when highlights overlap, the one added last wins", () => {
  const older = makeItem("older", 1, [[100, 100, 300, 100, 100, 112, 300, 112]]);
  const newer = makeItem("newer", 1, [[150, 100, 250, 100, 150, 112, 250, 112]]);
  assert.equal(findHighlightAt([older, newer], 1, 200, 106)?.id, "newer");
});
