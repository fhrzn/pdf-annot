import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";

export type PageGeometry = {
  origin: { left: number; top: number };
  zoom: number;
};

// The zoom is measured from the screen instead of read from pdf.js, because pdf.js rounds the page size
export function readPageGeometry(pdfViewer: PDFViewer, textLayer: HTMLElement, pageNumber: number): PageGeometry {
  const viewport = pdfViewer.getPageView(pageNumber - 1).viewport;
  const textLayerBox = textLayer.getBoundingClientRect();
  const zoom = viewport.scale * (textLayerBox.width / viewport.width);
  return { origin: { left: textLayerBox.left, top: textLayerBox.top }, zoom };
}

export type PagePoint = {
  pageNumber: number;
  x: number;
  y: number;
};

export function readPagePointUnderMouse(pdfViewer: PDFViewer, event: MouseEvent): PagePoint | undefined {
  if (!(event.target instanceof Element)) {
    return undefined;
  }
  const pageElement = event.target.closest<HTMLElement>(".page");
  const textLayer = pageElement?.querySelector<HTMLElement>(".textLayer");
  if (pageElement === null || pageElement === undefined || textLayer === null || textLayer === undefined) {
    return undefined;
  }

  const pageNumber = Number(pageElement.dataset.pageNumber);
  const geometry = readPageGeometry(pdfViewer, textLayer, pageNumber);
  return {
    pageNumber,
    x: (event.clientX - geometry.origin.left) / geometry.zoom,
    y: (event.clientY - geometry.origin.top) / geometry.zoom,
  };
}
