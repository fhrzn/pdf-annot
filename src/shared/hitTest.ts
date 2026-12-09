import type { AnnotationInfo } from "./annotationInfo.js";

function quadContainsPoint(quad: number[], x: number, y: number): boolean {
  const xValues = [quad[0], quad[2], quad[4], quad[6]];
  const yValues = [quad[1], quad[3], quad[5], quad[7]];
  return x >= Math.min(...xValues) && x <= Math.max(...xValues) && y >= Math.min(...yValues) && y <= Math.max(...yValues);
}

// When highlights overlap, the one added last is drawn on top, so it is the one that was clicked
export function findHighlightAt(items: AnnotationInfo[], pageNumber: number, x: number, y: number): AnnotationInfo | undefined {
  const highlightsOnPage = items.filter((item) => item.type === "Highlight" && item.pageNumber === pageNumber);
  const clickedHighlights = highlightsOnPage.filter((item) => item.quads.some((quad) => quadContainsPoint(quad, x, y)));
  return clickedHighlights[clickedHighlights.length - 1];
}
