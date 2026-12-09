import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePageNumber, scaleToPercent, wheelScaleFactor, zoomPercentOptions } from "../../shared/zoom.js";

test("a scale is shown as a rounded percentage", () => {
  assert.equal(scaleToPercent(1), 100);
  assert.equal(scaleToPercent(1.234), 123);
  assert.equal(scaleToPercent(0.495), 50);
});

test("the zoom options are in increasing order and include 100%", () => {
  assert.ok(zoomPercentOptions.includes(100));
  assert.deepEqual([...zoomPercentOptions].sort((first, second) => first - second), zoomPercentOptions);
});

test("scrolling up zooms in, scrolling down zooms out, and nothing changes without scrolling", () => {
  assert.ok(wheelScaleFactor(-5) > 1);
  assert.ok(wheelScaleFactor(5) < 1);
  assert.equal(wheelScaleFactor(0), 1);
});

test("one big mouse wheel step changes the zoom by at most about a quarter", () => {
  assert.ok(wheelScaleFactor(-100) <= Math.exp(0.25) + 1e-9);
  assert.ok(wheelScaleFactor(100) >= Math.exp(-0.25) - 1e-9);
  assert.ok(wheelScaleFactor(-3) < wheelScaleFactor(-30));
});

test("a typed page number is read, and one outside the document goes to the nearest page", () => {
  assert.equal(parsePageNumber("7", 19), 7);
  assert.equal(parsePageNumber(" 12 ", 19), 12);
  assert.equal(parsePageNumber("0", 19), 1);
  assert.equal(parsePageNumber("500", 19), 19);
});

test("text that is not a whole number is not a page", () => {
  assert.equal(parsePageNumber("", 19), undefined);
  assert.equal(parsePageNumber("abc", 19), undefined);
  assert.equal(parsePageNumber("3.5", 19), undefined);
  assert.equal(parsePageNumber("-2", 19), undefined);
});
