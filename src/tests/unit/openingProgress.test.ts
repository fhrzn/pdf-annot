import assert from "node:assert/strict";
import { test } from "node:test";
import { describeOpeningProgress, smallestFileWithProgressBytes } from "../../shared/openingProgress.js";

const megabyte = 1024 * 1024;

test("a large file shows its size in megabytes and the percentage read", () => {
  assert.equal(describeOpeningProgress(13 * megabyte, 26 * megabyte), "Opening 26 MB... 50%");
  assert.equal(describeOpeningProgress(0, 26 * megabyte), "Opening 26 MB... 0%");
  assert.equal(describeOpeningProgress(26 * megabyte, 26 * megabyte), "Opening 26 MB... 100%");
});

test("a small file shows no message", () => {
  assert.equal(describeOpeningProgress(megabyte, 2 * megabyte), undefined);
  assert.equal(describeOpeningProgress(smallestFileWithProgressBytes - 1, smallestFileWithProgressBytes - 1), undefined);
});

test("a file of exactly the limit shows a message", () => {
  assert.equal(describeOpeningProgress(0, smallestFileWithProgressBytes), "Opening 5 MB... 0%");
});

test("an unknown size shows no message, and the percentage never goes over 100", () => {
  assert.equal(describeOpeningProgress(5000, 0), undefined);
  assert.equal(describeOpeningProgress(30 * megabyte, 26 * megabyte), "Opening 26 MB... 100%");
});
