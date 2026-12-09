import * as mupdf from "mupdf";

// mupdf gives a date just before 1970 when the annotation has no date
export function hasDate(date: Date): boolean {
  return date.getTime() > 0;
}

export function readDateAsText(date: Date): string {
  return hasDate(date) ? date.toISOString() : "";
}

export function writeDates(annotation: mupdf.PDFAnnotation, createdAt: Date | undefined, modifiedAt: Date | undefined): void {
  if (createdAt !== undefined) {
    annotation.setCreationDate(createdAt);
  }
  if (modifiedAt !== undefined) {
    annotation.setModificationDate(modifiedAt);
  }
}
