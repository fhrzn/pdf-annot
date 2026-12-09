import assert from "node:assert/strict";
import { test } from "node:test";
import { colorNameForHex, colorToHex, defaultColorNameForAuthor, highlightColorNames, parseColor } from "../../shared/colors.js";

test("there are several highlight colors", () => {
  assert.ok(highlightColorNames.length >= 4);
  assert.ok(highlightColorNames.includes("yellow"));
});

test("a color can be given by name in any letter case, or as a hex code", () => {
  assert.deepEqual(parseColor("Green"), parseColor("green"));
  assert.deepEqual(parseColor("#ff0000"), [1, 0, 0]);
  assert.equal(colorToHex(parseColor("#336699")), "#336699");
});

test("an unknown color gives an error that lists the valid ones", () => {
  assert.throws(() => parseColor("purple-ish"), /unknown color "purple-ish", use yellow, green, blue, pink, orange or #rrggbb/);
  assert.throws(() => parseColor("#12345"), /unknown color/);
});

test("claude's highlights are blue by default and everyone else's are yellow", () => {
  assert.equal(defaultColorNameForAuthor("claude"), "blue");
  assert.equal(defaultColorNameForAuthor("Affandy"), "yellow");
});

test("a color that is not RGB has no hex code", () => {
  assert.equal(colorToHex([]), "");
  assert.equal(colorToHex([0.5]), "");
});

test("the name of a color is found from the hex value read back from a PDF, and unknown colors have no name", () => {
  for (const colorName of highlightColorNames) {
    const storedInPdf = parseColor(colorName).map(Math.fround);
    assert.equal(colorNameForHex(colorToHex(storedInPdf)), colorName);
  }
  assert.equal(colorNameForHex("#123456"), undefined);
  assert.equal(colorNameForHex(""), undefined);
});
