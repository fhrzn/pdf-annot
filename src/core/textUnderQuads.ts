import * as mupdf from "mupdf";

// A quad lists its corners as: upper left, upper right, lower left, lower right.
// Reading goes from the middle of the left edge to the middle of the right edge, which also works on rotated pages
export function textUnderQuads(pageText: mupdf.StructuredText, quads: mupdf.Quad[]): string {
  const lines: string[] = [];
  for (const quad of quads) {
    const leftPoint: mupdf.Point = [(quad[0] + quad[4]) / 2, (quad[1] + quad[5]) / 2];
    const rightPoint: mupdf.Point = [(quad[2] + quad[6]) / 2, (quad[3] + quad[7]) / 2];
    lines.push(pageText.copy(leftPoint, rightPoint));
  }
  return lines.join(" ").replace(/\s+/g, " ").trim();
}
