import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { makeTempDirectoryWithPdfCopy } from "../testHelpers.js";

const cliPath = path.resolve("dist/cli/index.js");

function runCli(args: string[]) {
  const result = spawnSync("node", [cliPath, ...args], { encoding: "utf8" });
  return { exitCode: result.status, output: result.stdout, errorOutput: result.stderr };
}

test("add --all then list --json returns every highlight with its text", () => {
  const { directory, pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const outputPath = path.join(directory, "annotated.pdf");

  const addResult = runCli(["add", pdfCopyPath, "--output", outputPath, "--quote", "color", "--all"]);
  assert.equal(addResult.exitCode, 0);
  assert.match(addResult.output, /added 214 highlight\(s\)/);

  const listResult = runCli(["list", outputPath, "--json"]);
  assert.equal(listResult.exitCode, 0);
  const annotationInfos = JSON.parse(listResult.output);
  assert.equal(annotationInfos.length, 214);
  assert.equal(annotationInfos[0].text.toLowerCase(), "color");
});

test("add on an ambiguous quote exits with code 1 and an explanation", () => {
  const { directory, pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const outputPath = path.join(directory, "annotated.pdf");

  const result = runCli(["add", pdfCopyPath, "--output", outputPath, "--quote", "color"]);
  assert.equal(result.exitCode, 1);
  assert.match(result.errorOutput, /matches 214 times/);
  assert.equal(fs.existsSync(outputPath), false);
});

test("text prints the page text and render writes a PNG file", () => {
  const { directory, pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const pngPath = path.join(directory, "page.png");

  const textResult = runCli(["text", pdfCopyPath, "--page", "1"]);
  assert.equal(textResult.exitCode, 0);
  assert.match(textResult.output, /Chromatic Journeys/);

  const renderResult = runCli(["render", pdfCopyPath, "--page", "1", "--output", pngPath]);
  assert.equal(renderResult.exitCode, 0);
  assert.ok(fs.statSync(pngPath).size > 1000);
});

test("a missing page number exits with code 1", () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();

  const result = runCli(["text", pdfCopyPath])
  assert.equal(result.exitCode, 1);
  assert.match(result.errorOutput, /--page is required/);
});

test("add --in-place --color writes into the same file and keeps the earlier bytes", () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const originalBytes = fs.readFileSync(pdfCopyPath);

  const addResult = runCli(["add", pdfCopyPath, "--in-place", "--quote", "Interplay of Color", "--page", "1", "--color", "green", "--note", "key idea"]);
  assert.equal(addResult.exitCode, 0, addResult.errorOutput);
  assert.match(addResult.output, new RegExp(`saved to ${pdfCopyPath}`));

  const savedBytes = fs.readFileSync(pdfCopyPath);
  assert.deepEqual(savedBytes.subarray(0, originalBytes.length), originalBytes);
  assert.ok(savedBytes.length > originalBytes.length);

  const listResult = runCli(["list", pdfCopyPath, "--json"]);
  const [annotation] = JSON.parse(listResult.output);
  assert.equal(annotation.color, "#8ce580");
  assert.equal(annotation.text, "Interplay of Color");
  assert.equal(annotation.note, "key idea");
  assert.notEqual(annotation.id, "");
  assert.notEqual(annotation.created, "");
  assert.equal(annotation.bounds.length, 4);
});

test("add rejects --in-place together with --output, a missing target and an unknown color", () => {
  const { directory, pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const outputPath = path.join(directory, "out.pdf");

  const both = runCli(["add", pdfCopyPath, "--in-place", "--output", outputPath, "--quote", "color", "--all"]);
  assert.equal(both.exitCode, 1);
  assert.match(both.errorOutput, /use either --in-place or --output/);

  const neither = runCli(["add", pdfCopyPath, "--quote", "color", "--all"]);
  assert.equal(neither.exitCode, 1);
  assert.match(neither.errorOutput, /--output is required for add, or use --in-place/);

  const badColor = runCli(["add", pdfCopyPath, "--in-place", "--quote", "Interplay of Color", "--page", "1", "--color", "purple-ish"]);
  assert.equal(badColor.exitCode, 1);
  assert.match(badColor.errorOutput, /unknown color/);
  assert.equal(fs.existsSync(outputPath), false);
});

test("index rebuilds the annotation index file from the PDF", () => {
  const { pdfCopyPath } = makeTempDirectoryWithPdfCopy();
  const addResult = runCli(["add", pdfCopyPath, "--in-place", "--quote", "Interplay of Color", "--page", "1", "--note", "first"]);
  assert.equal(addResult.exitCode, 0, addResult.errorOutput);
  fs.rmSync(`${pdfCopyPath}.annotations.json`);

  const indexResult = runCli(["index", pdfCopyPath]);

  assert.equal(indexResult.exitCode, 0, indexResult.errorOutput);
  assert.match(indexResult.output, /annotations\.json/);
  const index = JSON.parse(fs.readFileSync(`${pdfCopyPath}.annotations.json`, "utf8"));
  assert.equal(index.annotations.length, 1);
  assert.equal(index.annotations[0].note, "first");
});
