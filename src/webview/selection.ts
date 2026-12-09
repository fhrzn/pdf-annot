import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { mergeRectsIntoLines, rectToPageQuad } from "../shared/geometry.js";
import type { SelectionPart } from "../shared/messages.js";
import { readPageGeometry } from "./pageGeometry.js";

export type ReadSelection = {
  parts: SelectionPart[];
  // Where the selection ends on the screen, used to place the toolbar
  anchorRect: { left: number; bottom: number };
};

// A selection can run over several pages. This cuts the selection down to the part that lies inside one page's text layer
function clampRangeToElement(selectedRange: Range, element: HTMLElement): Range {
  const partRange = document.createRange();
  partRange.selectNodeContents(element);
  if (partRange.compareBoundaryPoints(Range.START_TO_START, selectedRange) < 0) {
    partRange.setStart(selectedRange.startContainer, selectedRange.startOffset);
  }
  if (partRange.compareBoundaryPoints(Range.END_TO_END, selectedRange) > 0) {
    partRange.setEnd(selectedRange.endContainer, selectedRange.endOffset);
  }
  return partRange;
}

export function readSelection(pdfViewer: PDFViewer): ReadSelection | undefined {
  const selection = window.getSelection();
  if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) {
    return undefined;
  }
  const selectedRange = selection.getRangeAt(0);

  const parts: SelectionPart[] = [];
  let anchorRect: ReadSelection["anchorRect"] | undefined;

  for (const textLayer of document.querySelectorAll<HTMLElement>(".textLayer")) {
    if (!selectedRange.intersectsNode(textLayer)) {
      continue;
    }
    const pageElement = textLayer.closest<HTMLElement>(".page");
    if (pageElement === null) {
      continue;
    }

    const pageNumber = Number(pageElement.dataset.pageNumber);
    const partRange = clampRangeToElement(selectedRange, textLayer);
    const text = partRange.toString().replace(/\s+/g, " ").trim();
    const lineRects = mergeRectsIntoLines(Array.from(partRange.getClientRects()));
    if (text === "" || lineRects.length === 0) {
      continue;
    }

    const geometry = readPageGeometry(pdfViewer, textLayer, pageNumber);

    parts.push({
      pageNumber,
      text,
      quads: lineRects.map((lineRect) => rectToPageQuad(lineRect, geometry.origin, geometry.zoom)),
    });
    const lastLine = lineRects[lineRects.length - 1];
    anchorRect = { left: lastLine.left, bottom: lastLine.bottom };
  }

  if (parts.length === 0 || anchorRect === undefined) {
    return undefined;
  }
  return { parts, anchorRect };
}
