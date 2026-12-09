import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { base64ToBytes } from "../../shared/base64ToBytes.js";

test("turns base64 text back into the same bytes", () => {
  const originalBytes = Buffer.from([0, 1, 2, 37, 80, 68, 70, 200, 255]);
  const base64 = originalBytes.toString("base64");

  const decodedBytes = base64ToBytes(base64);

  assert.ok(decodedBytes instanceof Uint8Array);
  assert.deepEqual(Array.from(decodedBytes), Array.from(originalBytes));
});

test("a whole PDF survives the base64 round trip byte for byte", () => {
  const pdfBytes = fs.readFileSync("src/tests/fixtures/126014744-fixture.pdf");
  const decodedBytes = base64ToBytes(pdfBytes.toString("base64"));

  assert.equal(decodedBytes.length, pdfBytes.length);
  assert.deepEqual(Buffer.from(decodedBytes), pdfBytes);
});
