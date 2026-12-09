import * as mupdf from "mupdf";
import fs from "fs";

const [inputPath, outputPath, phrase] = process.argv.slice(2);
if (!inputPath || !outputPath || !phrase) {
  console.error('usage: node save-and-reread.mjs <input.pdf> <output.pdf> "<phrase>"');
  process.exit(1);
}
if (inputPath === outputPath) {
  console.error("output must be a different file than the input");
  process.exit(1);
}

const originalBytes = fs.readFileSync(inputPath);
const pdf = mupdf.Document.openDocument(originalBytes, "application/pdf").asPDF();
const page = pdf.loadPage(0);

const matches = page.search(phrase);
if (matches.length === 0) {
  console.error("phrase not found on page 1:", phrase);
  process.exit(1);
}

const highlight = page.createAnnotation("Highlight");
highlight.setQuadPoints(matches[0]);
highlight.setColor([0.4, 0.7, 1]);
highlight.setContents("note from claude");
highlight.setAuthor("claude");
highlight.update();

const savedBytes = pdf.saveToBuffer("incremental").asUint8Array();
fs.writeFileSync(outputPath, savedBytes);
console.log("saved:", outputPath, "|", savedBytes.length, "bytes");

const originalIsPrefix = Buffer.compare(Buffer.from(savedBytes.slice(0, originalBytes.length)), originalBytes) === 0;
console.log("original bytes kept as prefix:", originalIsPrefix);

const reopenedPdf = mupdf.Document.openDocument(fs.readFileSync(outputPath), "application/pdf").asPDF();
const reopenedPage = reopenedPdf.loadPage(0);
const pageText = reopenedPage.toStructuredText();

let allTextMatches = true;
for (const annotation of reopenedPage.getAnnotations()) {
  const lines = [];
  for (const quad of annotation.getQuadPoints()) {
    const middleY = (quad[1] + quad[5]) / 2;
    const leftPoint = [quad[0], middleY];
    const rightPoint = [quad[6], middleY];
    lines.push(pageText.copy(leftPoint, rightPoint));
  }
  const textUnderHighlight = lines.join(" ").replace(/\s+/g, " ").trim();
  console.log("re-read:", annotation.getType(), "|", annotation.getAuthor(), "|", annotation.getContents(), "|", JSON.stringify(textUnderHighlight));
  if (textUnderHighlight !== phrase) {
    allTextMatches = false;
  }
}

console.log("text under highlight equals phrase:", allTextMatches);
if (!originalIsPrefix || !allTextMatches) {
  process.exit(1);
}
