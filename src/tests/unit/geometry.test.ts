import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeRectsIntoLines, rectToPageQuad } from "../../shared/geometry.js";

test("pieces of text on the same line are joined into one rectangle", () => {
  const pieces = [
    { left: 100, top: 50, right: 140, bottom: 62 },
    { left: 142, top: 50, right: 190, bottom: 62 },
    { left: 192, top: 51, right: 230, bottom: 63 },
  ];

  const lines = mergeRectsIntoLines(pieces);

  assert.deepEqual(lines, [{ left: 100, top: 50, right: 230, bottom: 63 }]);
});

test("each line of a selection gets its own rectangle, from top to bottom", () => {
  const pieces = [
    { left: 100, top: 80, right: 200, bottom: 92 },
    { left: 100, top: 50, right: 200, bottom: 62 },
    { left: 100, top: 65, right: 160, bottom: 77 },
  ];

  const lines = mergeRectsIntoLines(pieces);

  assert.deepEqual(
    lines.map((line) => line.top),
    [50, 65, 80],
  );
});

test("two columns on the same line stay apart when the gap between them is wide", () => {
  const pieces = [
    { left: 50, top: 100, right: 250, bottom: 112 },
    { left: 300, top: 100, right: 500, bottom: 112 },
  ];

  const lines = mergeRectsIntoLines(pieces);

  assert.equal(lines.length, 2);
  assert.equal(lines[0].right, 250);
  assert.equal(lines[1].left, 300);
});

test("rectangles that are too small to be text are dropped", () => {
  const pieces = [
    { left: 100, top: 50, right: 100.4, bottom: 62 },
    { left: 100, top: 50, right: 150, bottom: 50.5 },
    { left: 200, top: 50, right: 260, bottom: 62 },
  ];

  assert.deepEqual(mergeRectsIntoLines(pieces), [{ left: 200, top: 50, right: 260, bottom: 62 }]);
});

test("a screen rectangle becomes a quad in page points, using the page position and the zoom", () => {
  const rect = { left: 110, top: 220, right: 210, bottom: 240 };

  const quad = rectToPageQuad(rect, { left: 10, top: 20 }, 2);

  assert.deepEqual(quad, [50, 100, 100, 100, 50, 110, 100, 110]);
});

// The rectangles of a browser text selection (DOMRect) keep their values as getters on the class,
// so they cannot be copied with the spread syntax. This class behaves the same way
class RectWithGetters {
  constructor(
    private readonly leftValue: number,
    private readonly topValue: number,
    private readonly rightValue: number,
    private readonly bottomValue: number,
  ) {}
  get left() {
    return this.leftValue;
  }
  get top() {
    return this.topValue;
  }
  get right() {
    return this.rightValue;
  }
  get bottom() {
    return this.bottomValue;
  }
}

test("rectangles whose values are getters, like the ones from a browser, are merged correctly", () => {
  const pieces = [new RectWithGetters(100, 50, 140, 62), new RectWithGetters(142, 50, 190, 62), new RectWithGetters(100, 80, 200, 92)];

  const lines = mergeRectsIntoLines(pieces);

  assert.deepEqual(lines, [
    { left: 100, top: 50, right: 190, bottom: 62 },
    { left: 100, top: 80, right: 200, bottom: 92 },
  ]);
});
