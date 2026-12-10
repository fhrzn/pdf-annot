import fs from "node:fs";
import { makePaddedPdf } from "../dist/tests/testHelpers.js";

// Usage: node scripts/makeLargePdf.mjs <input.pdf> <output.pdf> <extra megabytes>
const [inputPath, outputPath, extraMegabytes] = process.argv.slice(2);
if (inputPath === undefined || outputPath === undefined || extraMegabytes === undefined) {
  console.error("usage: node scripts/makeLargePdf.mjs <input.pdf> <output.pdf> <extra megabytes>");
  process.exit(1);
}

makePaddedPdf(inputPath, outputPath, Number(extraMegabytes));
console.log(`wrote ${outputPath}: ${(fs.statSync(outputPath).size / 1024 / 1024).toFixed(1)} MB`);
