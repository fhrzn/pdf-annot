import { randomUUID } from "node:crypto";
import * as mupdf from "mupdf";
import { parseColor } from "../shared/colors.js";
import type { RgbColor } from "../shared/colors.js";
import type { AnnotationTarget } from "../shared/annotationInfo.js";
import type { SelectionPart } from "../shared/messages.js";
import { hasDate, writeDates } from "./annotationDates.js";
import { readAnnotationId } from "./annotationId.js";
import { writeAnnotationIndex } from "./annotationIndex.js";
import { withFileLock } from "./fileLock.js";
import { addHighlight } from "./highlight.js";
import { loadPageByNumber, openPdf } from "./openPdf.js";
import { textUnderQuads } from "./textUnderQuads.js";
import { writeFileAtomically } from "./writeFileAtomically.js";

export type NewHighlightRequest = {
  parts: SelectionPart[];
  color: string;
  note: string;
  author: string;
};

export type StoredHighlight = {
  id: string;
  pageNumber: number;
  quads: mupdf.Quad[];
  color: RgbColor;
  note: string;
  author: string;
  text: string;
  createdAt?: Date;
  modifiedAt?: Date;
};

function removeSpacesAndCase(text: string): string {
  return text.replace(/[\s­]+/g, "").toLowerCase();
}

function boundingBoxCenter(quads: mupdf.Quad[]): { x: number; y: number } {
  const xValues = quads.flatMap((quad) => [quad[0], quad[2], quad[4], quad[6]]);
  const yValues = quads.flatMap((quad) => [quad[1], quad[3], quad[5], quad[7]]);
  return {
    x: (Math.min(...xValues) + Math.max(...xValues)) / 2,
    y: (Math.min(...yValues) + Math.max(...yValues)) / 2,
  };
}

// The viewer sends where the selection is on the page and what text it contains.
// If the text under those coordinates is not the selected text, the coordinates are off (rotated page, columns,
// rounding), so the selected text is searched on the page and the match nearest to the selection is used
function chooseQuads(page: mupdf.PDFPage, part: SelectionPart): mupdf.Quad[] {
  const sentQuads: mupdf.Quad[] = part.quads;
  const pageText = page.toStructuredText("");
  const textUnderSentQuads = textUnderQuads(pageText, sentQuads);
  if (removeSpacesAndCase(textUnderSentQuads) === removeSpacesAndCase(part.text)) {
    return sentQuads;
  }

  const searchText = part.text.replace(/\s+/g, " ").trim();
  const matches = searchText === "" ? [] : page.search(searchText, "ignore-case");
  if (matches.length === 0) {
    return sentQuads;
  }

  const selectionCenter = boundingBoxCenter(sentQuads);
  let nearestMatch = matches[0];
  let nearestDistance = Infinity;
  for (const match of matches) {
    const matchCenter = boundingBoxCenter(match);
    const distance = Math.hypot(matchCenter.x - selectionCenter.x, matchCenter.y - selectionCenter.y);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestMatch = match;
    }
  }
  return nearestMatch;
}

function readStoredHighlight(page: mupdf.PDFPage, pageNumber: number, annotation: mupdf.PDFAnnotation): StoredHighlight {
  const quads = annotation.getQuadPoints();
  const color = annotation.getColor();
  const createdAt = annotation.getCreationDate();
  const modifiedAt = annotation.getModificationDate();
  return {
    id: readAnnotationId(annotation),
    pageNumber,
    quads,
    color: [color[0] ?? 1, color[1] ?? 0.9, color[2] ?? 0.3],
    note: annotation.getContents(),
    author: annotation.getAuthor(),
    text: textUnderQuads(page.toStructuredText(""), quads),
    createdAt: hasDate(createdAt) ? createdAt : undefined,
    modifiedAt: hasDate(modifiedAt) ? modifiedAt : undefined,
  };
}

function isTarget(annotation: mupdf.PDFAnnotation, pageNumber: number, target: AnnotationTarget): boolean {
  if (annotation.getType() !== "Highlight") {
    return false;
  }
  const annotationId = readAnnotationId(annotation);
  if (target.id !== "") {
    return annotationId === target.id;
  }
  if (annotationId !== "" || target.pageNumber !== pageNumber || target.bounds === undefined) {
    return false;
  }
  const bounds = annotation.getBounds();
  return target.bounds.every((value, index) => Math.abs(value - bounds[index]) < 1);
}

// Every edit: wait for the lock, read the file, change it, save only the new bytes after the old ones, replace the file
async function editPdfInPlace<Result>(pdfPath: string, edit: (pdf: mupdf.PDFDocument) => Result): Promise<Result> {
  let result: Result | undefined;
  await withFileLock(pdfPath, () => {
    const { pdf } = openPdf(pdfPath);
    result = edit(pdf);
    const savedBytes = pdf.saveToBuffer("incremental").asUint8Array();
    writeFileAtomically(pdfPath, savedBytes);
    writeAnnotationIndex(pdfPath, savedBytes);
  });
  return result as Result;
}

export function addHighlightsFromSelection(pdfPath: string, request: NewHighlightRequest): Promise<StoredHighlight[]> {
  const color = parseColor(request.color);

  return editPdfInPlace(pdfPath, (pdf) => {
    const addedHighlights: StoredHighlight[] = [];
    for (const part of request.parts) {
      const page = loadPageByNumber(pdf, part.pageNumber);
      const quads = chooseQuads(page, part);
      const id = randomUUID();
      const now = new Date();
      addHighlight(pdf, page, { quads, color, note: request.note, author: request.author, id, createdAt: now, modifiedAt: now });
      addedHighlights.push({
        id,
        pageNumber: part.pageNumber,
        quads,
        color,
        note: request.note,
        author: request.author,
        text: textUnderQuads(page.toStructuredText(""), quads),
        createdAt: now,
        modifiedAt: now,
      });
    }
    return addedHighlights;
  });
}

export function removeHighlights(pdfPath: string, targets: AnnotationTarget[]): Promise<StoredHighlight[]> {
  return editPdfInPlace(pdfPath, (pdf) => {
    const removedHighlights: StoredHighlight[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.countPages(); pageNumber++) {
      const page = loadPageByNumber(pdf, pageNumber);
      // A copy of the list, because deleting an annotation also removes it from the list being walked
      for (const annotation of [...page.getAnnotations()]) {
        if (targets.some((target) => isTarget(annotation, pageNumber, target))) {
          removedHighlights.push(readStoredHighlight(page, pageNumber, annotation));
          page.deleteAnnotation(annotation);
        }
      }
    }
    return removedHighlights;
  });
}

// A highlight from another tool has no id yet. It gets one here, so that undoing the restore can find it again
export function restoreHighlights(pdfPath: string, highlights: StoredHighlight[]): Promise<StoredHighlight[]> {
  return editPdfInPlace(pdfPath, (pdf) => {
    const restoredHighlights: StoredHighlight[] = [];
    for (const highlight of highlights) {
      const page = loadPageByNumber(pdf, highlight.pageNumber);
      const restored = { ...highlight, id: highlight.id === "" ? randomUUID() : highlight.id };
      addHighlight(pdf, page, restored);
      restoredHighlights.push(restored);
    }
    return restoredHighlights;
  });
}

function changeMatchingHighlights(pdfPath: string, target: AnnotationTarget, change: (annotation: mupdf.PDFAnnotation) => void): Promise<StoredHighlight[]> {
  return editPdfInPlace(pdfPath, (pdf) => {
    const changedHighlights: StoredHighlight[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.countPages(); pageNumber++) {
      const page = loadPageByNumber(pdf, pageNumber);
      for (const annotation of page.getAnnotations()) {
        if (isTarget(annotation, pageNumber, target)) {
          change(annotation);
          writeDates(annotation, undefined, new Date());
          annotation.update();
          changedHighlights.push(readStoredHighlight(page, pageNumber, annotation));
        }
      }
    }
    return changedHighlights;
  });
}

export function updateHighlightNote(pdfPath: string, target: AnnotationTarget, note: string): Promise<StoredHighlight[]> {
  return changeMatchingHighlights(pdfPath, target, (annotation) => annotation.setContents(note));
}

export function updateHighlightColor(pdfPath: string, target: AnnotationTarget, colorName: string): Promise<StoredHighlight[]> {
  const color = parseColor(colorName);
  return changeMatchingHighlights(pdfPath, target, (annotation) => annotation.setColor(color));
}
