import * as mupdf from "mupdf";
import type { RgbColor } from "../shared/colors.js";
import { writeDates } from "./annotationDates.js";

export type HighlightSpec = {
  quads: mupdf.Quad[];
  color: RgbColor;
  note: string;
  author: string;
  id?: string;
  createdAt?: Date;
  modifiedAt?: Date;
};

export function addHighlight(pdf: mupdf.PDFDocument, page: mupdf.PDFPage, spec: HighlightSpec): void {
  const annotation = page.createAnnotation("Highlight");
  annotation.setQuadPoints(spec.quads);
  annotation.setColor(spec.color);
  annotation.setContents(spec.note);
  annotation.setAuthor(spec.author);
  if (spec.id !== undefined && spec.id !== "") {
    annotation.getObject().put("NM", pdf.newString(spec.id));
  }
  writeDates(annotation, spec.createdAt, spec.modifiedAt);
  annotation.update();
}
