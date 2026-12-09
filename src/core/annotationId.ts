import * as mupdf from "mupdf";

// The id is stored in the standard /NM (name) field of the annotation, so it stays in the PDF
export function readAnnotationId(annotation: mupdf.PDFAnnotation): string {
  const nameValue = annotation.getObject().get("NM");
  if (nameValue === null || nameValue === undefined || !nameValue.isString()) {
    return "";
  }
  return nameValue.asString();
}
