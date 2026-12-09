import type { Quad } from "mupdf";

export type { AnnotationInfo } from "../shared/annotationInfo.js";

export type QuoteMatch = {
  pageNumber: number;
  quads: Quad[];
};
