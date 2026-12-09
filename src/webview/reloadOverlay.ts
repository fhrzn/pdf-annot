import type { EventBus } from "pdfjs-dist/web/pdf_viewer.mjs";

export type ReloadOverlay = {
  remove: () => void;
};

const giveUpWaitingMs = 1500;

function pageCanvasesInView(container: HTMLElement): HTMLCanvasElement[] {
  return [...container.querySelectorAll<HTMLCanvasElement>(".page canvas")].filter((canvas) => canvas.width > 0 && canvas.height > 0);
}

// Highlights are drawn into the page canvas by pdf.js, so copying the canvas pixels is enough to keep them on screen.
// Only the part of each canvas that lies inside the window is copied, so the memory used depends on the size of the window,
// not on the zoom or the size of the page
export function coverVisiblePages(container: HTMLElement): ReloadOverlay {
  const containerBox = container.getBoundingClientRect();
  const visibleLeft = containerBox.left;
  const visibleTop = containerBox.top;
  const visibleRight = visibleLeft + container.clientWidth;
  const visibleBottom = visibleTop + container.clientHeight;

  const overlay = document.createElement("div");
  overlay.id = "reloadOverlay";
  overlay.style.left = `${visibleLeft}px`;
  overlay.style.top = `${visibleTop}px`;
  overlay.style.width = `${container.clientWidth}px`;
  overlay.style.height = `${container.clientHeight}px`;

  for (const pageCanvas of pageCanvasesInView(container)) {
    const canvasBox = pageCanvas.getBoundingClientRect();
    const left = Math.max(canvasBox.left, visibleLeft);
    const top = Math.max(canvasBox.top, visibleTop);
    const right = Math.min(canvasBox.right, visibleRight);
    const bottom = Math.min(canvasBox.bottom, visibleBottom);
    if (right <= left || bottom <= top) {
      continue;
    }

    const pixelsPerCssPixelX = pageCanvas.width / canvasBox.width;
    const pixelsPerCssPixelY = pageCanvas.height / canvasBox.height;
    const copy = document.createElement("canvas");
    copy.width = Math.max(1, Math.round((right - left) * pixelsPerCssPixelX));
    copy.height = Math.max(1, Math.round((bottom - top) * pixelsPerCssPixelY));
    copy.getContext("2d")?.drawImage(
      pageCanvas,
      (left - canvasBox.left) * pixelsPerCssPixelX,
      (top - canvasBox.top) * pixelsPerCssPixelY,
      copy.width,
      copy.height,
      0,
      0,
      copy.width,
      copy.height,
    );
    copy.style.left = `${left - visibleLeft}px`;
    copy.style.top = `${top - visibleTop}px`;
    copy.style.width = `${copy.width / pixelsPerCssPixelX}px`;
    copy.style.height = `${copy.height / pixelsPerCssPixelY}px`;
    overlay.appendChild(copy);
  }

  document.body.appendChild(overlay);

  return {
    remove: () => {
      // A canvas of size 0 gives its memory back at once, instead of when the browser next cleans up
      for (const copy of overlay.querySelectorAll("canvas")) {
        copy.width = 0;
        copy.height = 0;
      }
      overlay.remove();
    },
  };
}

function everyPageInViewIsDrawn(container: HTMLElement): boolean {
  const containerBox = container.getBoundingClientRect();
  const pagesInView = [...container.querySelectorAll<HTMLElement>(".page")].filter((pageElement) => {
    const pageBox = pageElement.getBoundingClientRect();
    return pageBox.bottom > containerBox.top && pageBox.top < containerBox.bottom;
  });
  return pagesInView.length > 0 && pagesInView.every((pageElement) => pageElement.dataset.loaded === "true");
}

// Resolves when the pages that are in view have been drawn again after the reload, or after a time limit,
// so the old pages can never stay on screen for good
export function waitForVisiblePagesToDraw(container: HTMLElement, eventBus: EventBus): Promise<void> {
  return new Promise((resolve) => {
    function finish(): void {
      clearTimeout(timeout);
      eventBus.off("pagerendered", onPageRendered);
      // Two frames later, so the new pages have really been painted before the old ones are taken away
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }

    function onPageRendered(): void {
      if (everyPageInViewIsDrawn(container)) {
        finish();
      }
    }

    const timeout = setTimeout(finish, giveUpWaitingMs);
    eventBus.on("pagerendered", onPageRendered);
  });
}
