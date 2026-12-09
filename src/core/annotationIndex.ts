import path from "node:path";
import { listAnnotations } from "./listAnnotations.js";
import { openPdfFromBytes } from "./openPdf.js";
import { writeFileAtomically } from "./writeFileAtomically.js";

export function indexPathFor(pdfPath: string): string {
  return `${pdfPath}.annotations.json`;
}

function latestChangeOf(item: { created: string; modified: string }): string {
  return item.modified === "" ? item.created : item.modified;
}

// The PDF stays the only source of truth. This file is a copy for tools that should not have to parse the PDF,
// so it is rebuilt from the PDF every time and can be deleted at any time
export function writeAnnotationIndex(pdfPath: string, pdfBytes: Uint8Array): void {
  const { pdf } = openPdfFromBytes(pdfBytes, pdfPath);
  const annotations = listAnnotations(pdf).map((item) => ({
    id: item.id,
    page: item.pageNumber,
    type: item.type,
    author: item.author,
    color: item.color,
    text: item.text,
    note: item.note,
    created: item.created,
    modified: item.modified,
  }));

  // Dates are in the ISO format, so comparing them as text sorts them in time order. Annotations without a date go last
  const newestFirst = annotations.sort((first, second) => latestChangeOf(second).localeCompare(latestChangeOf(first)));

  const index = {
    pdf: path.basename(pdfPath),
    updatedAt: new Date().toISOString(),
    annotations: newestFirst,
  };
  writeFileAtomically(indexPathFor(pdfPath), Buffer.from(JSON.stringify(index, null, 2)));
}
