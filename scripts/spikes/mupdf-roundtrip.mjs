import * as mupdf from "mupdf";
import fs from "fs";
import os from "os";
import path from "path";

const [src, query = "Geolocation"] = process.argv.slice(2);
if (!src) {
  console.error("usage: node mupdf-roundtrip.mjs <pdf> [query]");
  process.exit(1);
}

const copy = path.join(os.tmpdir(), "mupdf-roundtrip.pdf");
fs.copyFileSync(src, copy);
const orig = fs.readFileSync(copy);

const pdf = mupdf.Document.openDocument(orig, "application/pdf").asPDF();
const page = pdf.loadPage(0);
console.log("pages:", pdf.countPages());
console.log("existing annots:", page.getAnnotations().length);

const hits = page.search(query);
console.log("search hits:", hits.length);
if (!hits.length) process.exit(1);

const annot = page.createAnnotation("Highlight");
annot.setQuadPoints(hits[0]);
annot.setColor([0.4, 0.7, 1]);
annot.setContents("note from claude");
annot.setAuthor("claude");
annot.update();

const out = pdf.saveToBuffer("incremental").asUint8Array();
fs.writeFileSync(copy, out);
const kept = Buffer.compare(Buffer.from(out.slice(0, orig.length)), orig) === 0;
console.log("prefix preserved:", kept, "| grew", out.length - orig.length);

const reread = mupdf.Document.openDocument(fs.readFileSync(copy), "application/pdf").asPDF();
for (const a of reread.loadPage(0).getAnnotations()) {
  console.log("read back:", a.getType(), a.getAuthor(), "|", a.getContents(), "|", a.getBounds().map(Math.round));
}
