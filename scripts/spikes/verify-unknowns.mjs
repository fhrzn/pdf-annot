import * as mupdf from "mupdf";
import fs from "fs";

const [pdfPath, pngPath, query = "Geolocation"] = process.argv.slice(2);
const pdf = mupdf.Document.openDocument(fs.readFileSync(pdfPath), "application/pdf").asPDF();

console.log("--- 1. search hit count ---");
const firstPage = pdf.loadPage(0);
const matches = firstPage.search(query);
console.log("page 1 matches:", matches.length);
for (const match of matches) {
  console.log("  quads in this match:", match.length);
}

let totalMatches = 0;
for (let pageNumber = 0; pageNumber < pdf.countPages(); pageNumber++) {
  totalMatches += pdf.loadPage(pageNumber).search(query).length;
}
console.log("all pages matches:", totalMatches);

console.log("--- 2. text under existing highlights ---");
if (firstPage.getAnnotations().length === 0 && matches.length > 0) {
  const temporaryHighlight = firstPage.createAnnotation("Highlight");
  temporaryHighlight.setQuadPoints(matches[0]);
  temporaryHighlight.update();
  console.log("no annotations on page 1, added an unsaved test highlight");
}

const pageText = firstPage.toStructuredText();
for (const annotation of firstPage.getAnnotations()) {
  const quads = annotation.getQuadPoints();
  const lines = [];
  for (const quad of quads) {
    const middleY = (quad[1] + quad[5]) / 2;
    const leftPoint = [quad[0], middleY];
    const rightPoint = [quad[6], middleY];
    lines.push(pageText.copy(leftPoint, rightPoint));
  }
  console.log(annotation.getAuthor(), "|", lines.join(" ").replace(/\s+/g, " ").trim());
}

console.log("--- 3. page text and PNG ---");
const text = pageText.asText();
console.log("page 1 text length:", text.length);
console.log(text.slice(0, 200));

const pixmap = firstPage.toPixmap(mupdf.Matrix.scale(2, 2), mupdf.ColorSpace.DeviceRGB, false);
const png = pixmap.asPNG();
fs.writeFileSync(pngPath, png);
console.log("png bytes:", png.length, "size:", pixmap.getWidth(), "x", pixmap.getHeight());
