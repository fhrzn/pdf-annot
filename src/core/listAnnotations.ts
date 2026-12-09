import * as mupdf from "mupdf";
import { colorToHex } from "../shared/colors.js";
import { readDateAsText } from "./annotationDates.js";
import { readAnnotationId } from "./annotationId.js";
import { loadPageByNumber } from "./openPdf.js";
import { textUnderQuads } from "./textUnderQuads.js";
import type { AnnotationInfo } from "./types.js";

const typesWithQuadPoints = ["Highlight", "Underline", "Squiggly", "StrikeOut"];

export function listAnnotations(pdf: mupdf.PDFDocument, pageNumber?: number): AnnotationInfo[] {
  const firstPage = pageNumber === undefined ? 1 : pageNumber;
  const lastPage = pageNumber === undefined ? pdf.countPages() : pageNumber;

  const annotationInfos: AnnotationInfo[] = [];
  for (let number = firstPage; number <= lastPage; number++) {
    const page = loadPageByNumber(pdf, number);
    const pageText = page.toStructuredText("");

    for (const annotation of page.getAnnotations()) {
      const type = annotation.getType();
      const hasQuadPoints = typesWithQuadPoints.includes(type);
      const quads = hasQuadPoints ? annotation.getQuadPoints() : [];
      const bounds = annotation.getBounds();
      annotationInfos.push({
        id: readAnnotationId(annotation),
        pageNumber: number,
        type,
        author: annotation.getAuthor(),
        note: annotation.getContents(),
        text: hasQuadPoints ? textUnderQuads(pageText, quads) : "",
        color: colorToHex(annotation.getColor()),
        bounds: [bounds[0], bounds[1], bounds[2], bounds[3]],
        quads,
        created: readDateAsText(annotation.getCreationDate()),
        modified: readDateAsText(annotation.getModificationDate()),
      });
    }
  }
  return annotationInfos;
}
