import assert from "node:assert/strict";
import { test } from "node:test";
import type { AnnotationInfo } from "../../shared/annotationInfo.js";
import { sortAnnotations } from "../../shared/sortAnnotations.js";

function makeItem(id: string, pageNumber: number, top: number, created: string, modified: string): AnnotationInfo {
  return { id, pageNumber, type: "Highlight", author: "", note: "", text: "", color: "", bounds: [0, top, 10, top + 10], quads: [], created, modified };
}

const first = makeItem("first", 1, 100, "2026-12-01T10:00:00.000Z", "");
const second = makeItem("second", 1, 300, "2026-12-03T10:00:00.000Z", "");
const third = makeItem("third", 2, 50, "2026-12-02T10:00:00.000Z", "");
const editedLater = makeItem("editedLater", 3, 10, "2026-11-01T10:00:00.000Z", "2026-12-05T10:00:00.000Z");
const noDate = makeItem("noDate", 1, 200, "", "");

function idsOf(items: AnnotationInfo[]): string[] {
  return items.map((item) => item.id);
}

test("reading order sorts by page, then by position on the page", () => {
  const sorted = sortAnnotations([third, second, noDate, first], "reading");
  assert.deepEqual(idsOf(sorted), ["first", "noDate", "second", "third"]);
});

test("newest first uses the last change, which is the modified date when there is one", () => {
  const sorted = sortAnnotations([first, second, third, editedLater], "newest");
  assert.deepEqual(idsOf(sorted), ["editedLater", "second", "third", "first"]);
});

test("oldest first is the reverse order of the dates", () => {
  const sorted = sortAnnotations([first, second, third, editedLater], "oldest");
  assert.deepEqual(idsOf(sorted), ["first", "third", "second", "editedLater"]);
});

test("an annotation with no date goes to the end in both date orders", () => {
  assert.deepEqual(idsOf(sortAnnotations([noDate, first, second], "newest")), ["second", "first", "noDate"]);
  assert.deepEqual(idsOf(sortAnnotations([noDate, first, second], "oldest")), ["first", "second", "noDate"]);
});

test("annotations with the same time stay in reading order, whatever order they came in", () => {
  const sameTime = "2026-12-04T10:00:00.000Z";
  const lowOnPageOne = makeItem("lowOnPageOne", 1, 400, sameTime, "");
  const highOnPageOne = makeItem("highOnPageOne", 1, 20, sameTime, "");
  const onPageTwo = makeItem("onPageTwo", 2, 5, sameTime, "");

  assert.deepEqual(idsOf(sortAnnotations([onPageTwo, lowOnPageOne, highOnPageOne], "newest")), ["highOnPageOne", "lowOnPageOne", "onPageTwo"]);
  assert.deepEqual(idsOf(sortAnnotations([onPageTwo, lowOnPageOne, highOnPageOne], "oldest")), ["highOnPageOne", "lowOnPageOne", "onPageTwo"]);
});

test("sorting does not change the list it is given", () => {
  const items = [third, first];
  sortAnnotations(items, "newest");
  assert.deepEqual(idsOf(items), ["third", "first"]);
});
