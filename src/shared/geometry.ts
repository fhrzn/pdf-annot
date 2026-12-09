// Corners in the order the PDF format uses: upper left, upper right, lower left, lower right
export type PageQuad = [number, number, number, number, number, number, number, number];

export type ClientRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

const smallestUsefulSizePx = 1;
const biggestGapAsShareOfLineHeight = 0.6;

function overlapsVertically(first: ClientRect, second: ClientRect): boolean {
  const overlap = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
  const smallerHeight = Math.min(first.bottom - first.top, second.bottom - second.top);
  return overlap > smallerHeight / 2;
}

function isCloseHorizontally(first: ClientRect, second: ClientRect): boolean {
  const gap = Math.max(second.left - first.right, first.left - second.right);
  const lineHeight = Math.max(first.bottom - first.top, second.bottom - second.top);
  return gap <= lineHeight * biggestGapAsShareOfLineHeight;
}

// A text selection gives one rectangle per piece of text. This joins the pieces of each line into one rectangle,
// but keeps pieces apart when there is a wide gap, for example between two columns
export function mergeRectsIntoLines(rects: ClientRect[]): ClientRect[] {
  const usableRects = rects.filter(
    (rect) => rect.right - rect.left >= smallestUsefulSizePx && rect.bottom - rect.top >= smallestUsefulSizePx,
  );
  const rectsFromLeftToRight = [...usableRects].sort((first, second) => first.left - second.left);

  const lines: ClientRect[] = [];
  for (const rect of rectsFromLeftToRight) {
    const lineToJoin = lines.find((line) => overlapsVertically(line, rect) && isCloseHorizontally(line, rect));
    if (lineToJoin === undefined) {
      // The four values are copied one by one: the rectangles of a browser selection keep them as getters, which `...rect` would not copy
      lines.push({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
    } else {
      lineToJoin.left = Math.min(lineToJoin.left, rect.left);
      lineToJoin.right = Math.max(lineToJoin.right, rect.right);
      lineToJoin.top = Math.min(lineToJoin.top, rect.top);
      lineToJoin.bottom = Math.max(lineToJoin.bottom, rect.bottom);
    }
  }
  return lines.sort((first, second) => first.top - second.top || first.left - second.left);
}

// The page is drawn at a zoom, so a screen position is divided by the zoom to get a position on the page
export function rectToPageQuad(rect: ClientRect, pageOrigin: { left: number; top: number }, zoom: number): PageQuad {
  const left = (rect.left - pageOrigin.left) / zoom;
  const right = (rect.right - pageOrigin.left) / zoom;
  const top = (rect.top - pageOrigin.top) / zoom;
  const bottom = (rect.bottom - pageOrigin.top) / zoom;
  return [left, top, right, top, left, bottom, right, bottom];
}
