import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import puppeteer from "puppeteer-core";
import type { Browser, Page } from "puppeteer-core";
import { makePaddedPdf } from "../testHelpers.js";
import { startStaticServer } from "./staticServer.js";
import type { StaticServer } from "./staticServer.js";

const chromePath = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const plainPdf = "src/tests/fixtures/126014744-fixture.pdf";
const twoAuthorsPdf = "src/tests/fixtures/126014744-two-authors-fixture.pdf";
const largePdf = "src/tests/fixtures/The KnowWhereGraph  A Large‐Scale Geo‐Knowledge Graph for Interdisciplinary Knowledge.pdf";

const outputFolder = "dist/viewer-test-output";
const paddedPdf = `${outputFolder}/padded-26mb.pdf`;

let server: StaticServer;
let browser: Browser;

before(async () => {
  assert.ok(fs.existsSync(chromePath), `Chrome not found at ${chromePath}, set CHROME_PATH`);
  assert.ok(fs.existsSync(twoAuthorsPdf), `${twoAuthorsPdf} is missing`);
  assert.ok(fs.existsSync(largePdf), `${largePdf} is missing`);
  fs.mkdirSync(outputFolder, { recursive: true });
  makePaddedPdf(largePdf, paddedPdf, 23);
  server = await startStaticServer(".");
  browser = await puppeteer.launch({ executablePath: chromePath, headless: true });
});

after(async () => {
  await browser.close();
  await server.close();
});

async function openViewer(pdfPath: string): Promise<Page> {
  const page = await browser.newPage();
  await page.setViewport({ width: 1000, height: 900 });
  await page.goto(`http://localhost:${server.port}/dist/webview/index.html?pdf=/${encodeURI(pdfPath)}`);
  await page.waitForFunction("window.pdfannotState !== undefined", { timeout: 20000 });
  await waitForFirstPageToRender(page);
  return page;
}

async function waitForFirstPageToRender(page: Page): Promise<void> {
  await page.waitForFunction("document.querySelector('.page[data-page-number=\"1\"][data-loaded=\"true\"] canvas') !== null", {
    timeout: 20000,
  });
}

async function countHighlightPixels(page: Page): Promise<{ blue: number; yellow: number }> {
  return page.evaluate(() => {
    const canvas = document.querySelector('.page[data-page-number="1"] canvas') as HTMLCanvasElement;
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    const isClose = (value: number, target: number) => Math.abs(value - target) < 25;

    let blue = 0;
    let yellow = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      const [red, green, blueValue] = [pixels[index], pixels[index + 1], pixels[index + 2]];
      if (isClose(red, 102) && isClose(green, 179) && isClose(blueValue, 255)) {
        blue++;
      }
      if (isClose(red, 255) && isClose(green, 230) && isClose(blueValue, 77)) {
        yellow++;
      }
    }
    return { blue, yellow };
  });
}

let reloadCounter = 0;

async function sendPdfToViewer(page: Page, pdfPath: string): Promise<number> {
  const startedAt = Date.now();
  reloadCounter++;
  await page.evaluate(
    (url) => {
      (window as any).stateBeforeReload = (window as any).pdfannotState;
      window.postMessage({ type: "load", url, sentAt: Date.now() }, "*");
    },
    `/${encodeURI(pdfPath)}?v=${reloadCounter}`,
  );
  await page.waitForFunction("window.pdfannotState !== window.stateBeforeReload", { timeout: 20000 });
  return Date.now() - startedAt;
}

test("pdf.js draws the highlights written by mupdf, in the color stored for each author", async () => {
  const plainPage = await openViewer(plainPdf);
  const plainPixels = await countHighlightPixels(plainPage);
  await plainPage.close();

  const page = await openViewer(twoAuthorsPdf);
  const state = await page.evaluate("window.pdfannotState");
  const pixels = await countHighlightPixels(page);
  const screenshotPath = path.join(os.tmpdir(), "pdfannot-viewer-two-authors.png");
  await page.screenshot({ path: screenshotPath });
  await page.close();

  console.log("plain PDF pixels:", JSON.stringify(plainPixels));
  console.log("two-authors PDF pixels:", JSON.stringify(pixels));
  console.log("screenshot:", screenshotPath);

  assert.deepEqual({ pages: (state as any).pageCount, highlights: (state as any).annotationCount }, { pages: 19, highlights: 4 });
  assert.ok(plainPixels.blue < 50 && plainPixels.yellow < 50, "the PDF without annotations must have no highlight colors");
  assert.ok(pixels.blue > 200, `expected blue highlight pixels for claude, got ${pixels.blue}`);
  assert.ok(pixels.yellow > 200, `expected yellow highlight pixels for the other author, got ${pixels.yellow}`);
});

test("a paper with spaces and a non-ASCII hyphen in its file name opens by URL and reports its load timings", async () => {
  const page = await openViewer(largePdf);
  const state = (await page.evaluate("window.pdfannotState")) as { pageCount: number };
  await page.waitForFunction("window.pdfannotTimings !== undefined", { timeout: 20000 });
  const timings = (await page.evaluate("window.pdfannotTimings")) as Record<string, number>;
  await page.close();

  console.log("load timings:", JSON.stringify(timings));
  assert.equal(state.pageCount, 20);
  assert.equal(timings.fileBytes, fs.statSync(largePdf).size);
  assert.ok(timings.parsedMs > 0 && timings.firstPageRenderedMs >= timings.parsedMs, "the parsed time must come before the first page");
});

test("a large file shows how far it is opened, and a small file shows no message", async () => {
  const largePage = await openViewer(`${paddedPdf}?slow`);
  const largeMessages = (await largePage.evaluate("window.pdfannotOpeningMessages")) as string[];
  const statusAfterOpening = await largePage.evaluate("document.getElementById('statusMessage').textContent");
  await largePage.close();

  const smallPage = await openViewer(plainPdf);
  const smallMessages = (await smallPage.evaluate("window.pdfannotOpeningMessages")) as string[];
  await smallPage.close();

  console.log(`26 MB file: ${largeMessages.length} messages, first "${largeMessages[0]}", last "${largeMessages[largeMessages.length - 1]}"`);
  assert.ok(largeMessages.length > 1, "the progress should be shown more than once while the file is read");
  assert.ok(largeMessages.every((message) => /^Opening 27 MB\.\.\. \d+%$/.test(message)), `unexpected messages: ${JSON.stringify(largeMessages.slice(0, 3))}`);
  const percents = largeMessages.map((message) => Number(/(\d+)%/.exec(message)![1]));
  assert.ok(percents[0] < 50 && percents[percents.length - 1] >= 99, `the percentage should grow from the start to the end: ${JSON.stringify(percents)}`);
  assert.deepEqual([...percents].sort((first, second) => first - second), percents, "the percentage should never go down");
  assert.equal(statusAfterOpening, "", "the message must be gone when the first page is shown");
  assert.deepEqual(smallMessages, []);
});

test("hovering a highlight that has a note shows no note popup", async () => {
  const page = await openViewer(twoAuthorsPdf);
  await page.waitForSelector(".annotationLayer section.highlightAnnotation.popupTriggerArea", { timeout: 20000 });

  await page.hover(".annotationLayer section.highlightAnnotation.popupTriggerArea");
  await new Promise((resolve) => setTimeout(resolve, 500));

  const popupsOnScreen = (await page.evaluate(() => {
    const popups = [...document.querySelectorAll<HTMLElement>(".annotationLayer .popupAnnotation, .annotationLayer .popup")];
    return popups.filter((popup) => popup.getClientRects().length > 0).map((popup) => popup.textContent ?? "");
  })) as string[];
  await page.close();

  console.log("popups on screen while hovering:", JSON.stringify(popupsOnScreen));
  assert.deepEqual(popupsOnScreen, []);
});

test("a reload keeps the zoom, the page and the scroll position", async () => {
  const page = await openViewer(twoAuthorsPdf);

  await page.click("#zoomIn");
  await page.evaluate("document.getElementById('viewerContainer').scrollTop = 3000");
  await new Promise((resolve) => setTimeout(resolve, 500));
  const readView = () =>
    page.evaluate(() => ({
      scrollTop: Math.round(document.getElementById("viewerContainer")!.scrollTop),
      page: (window as any).pdfViewer.currentPageNumber,
      scale: String((window as any).pdfViewer.currentScaleValue),
    }));
  const before = await readView();

  await sendPdfToViewer(page, twoAuthorsPdf);
  await new Promise((resolve) => setTimeout(resolve, 500));
  const afterReload = await readView();
  await page.close();

  console.log("view before reload:", JSON.stringify(before));
  console.log("view after reload: ", JSON.stringify(afterReload));
  assert.ok(before.scrollTop > 1000, "the test needs to start scrolled down the document");
  assert.equal(afterReload.page, before.page);
  assert.equal(afterReload.scale, before.scale);
  assert.ok(Math.abs(afterReload.scrollTop - before.scrollTop) <= 2, `scroll moved from ${before.scrollTop} to ${afterReload.scrollTop}`);
});

test("a reload with a changed file shows the new highlights within 2 seconds", async () => {
  const page = await openViewer(plainPdf);
  const before = await countHighlightPixels(page);

  const elapsedMs = await sendPdfToViewer(page, twoAuthorsPdf);
  await waitForFirstPageToRender(page);
  const state = await page.evaluate("window.pdfannotState");
  const after = await countHighlightPixels(page);
  await page.close();

  console.log("reload took", elapsedMs, "ms");
  assert.equal((state as any).annotationCount, 4);
  assert.ok(before.blue < 50 && after.blue > 200, `blue pixels before ${before.blue}, after ${after.blue}`);
  assert.ok(elapsedMs < 2000, `the reload took ${elapsedMs} ms`);
});

type RecordedFrames = {
  totalFrames: number;
  blankFrames: number;
  framesWithOverlay: number;
  biggestOverlayPixels: number;
  windowPixels: number;
  pageCanvasPixels: number;
  pixelsPerCssPixel: number;
};

// Records every animation frame while the file is reloaded. A frame is blank when the middle of the window
// shows neither a rendered page nor the copy of the old page that covers the new pages while they render
async function reloadWhileRecordingFrames(page: Page, pdfPath: string): Promise<RecordedFrames> {
  await page.evaluate(() => {
    const container = document.getElementById("viewerContainer") as HTMLElement;
    const containerBox = container.getBoundingClientRect();

    function canvasShowsInk(canvas: HTMLCanvasElement): boolean {
      if (canvas.width === 0 || canvas.height === 0) {
        return false;
      }
      const smallCanvas = document.createElement("canvas");
      smallCanvas.width = 24;
      smallCanvas.height = 24;
      const context = smallCanvas.getContext("2d")!;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, 24, 24);
      context.drawImage(canvas, 0, 0, 24, 24);
      const pixels = context.getImageData(0, 0, 24, 24).data;
      for (let index = 0; index < pixels.length; index += 4) {
        if (pixels[index] + pixels[index + 1] + pixels[index + 2] < 3 * 250) {
          return true;
        }
      }
      return false;
    }

    function frameIsBlankAt(x: number, y: number): boolean {
      const element = document.elementFromPoint(x, y);
      const canvas = element instanceof HTMLCanvasElement ? element : element?.closest(".page")?.querySelector("canvas");
      return !(canvas instanceof HTMLCanvasElement) || !canvasShowsInk(canvas);
    }

    let probe = { x: 0, y: 0 };
    for (let row = 1; row <= 9; row++) {
      for (let column = 2; column <= 8; column++) {
        const x = containerBox.left + (containerBox.width * column) / 10;
        const y = containerBox.top + (containerBox.height * row) / 10;
        if (probe.x === 0 && !frameIsBlankAt(x, y)) {
          probe = { x, y };
        }
      }
    }

    const largestPageCanvas = [...document.querySelectorAll<HTMLCanvasElement>(".page canvas")].sort((first, second) => second.width * second.height - first.width * first.height)[0];
    const frames = {
      totalFrames: 0,
      blankFrames: 0,
      framesWithOverlay: 0,
      biggestOverlayPixels: 0,
      windowPixels: container.clientWidth * container.clientHeight,
      pageCanvasPixels: largestPageCanvas.width * largestPageCanvas.height,
      pixelsPerCssPixel: largestPageCanvas.width / largestPageCanvas.getBoundingClientRect().width,
      probeFound: probe.x !== 0,
      running: true,
    };
    (window as unknown as { pdfannotFrames: typeof frames }).pdfannotFrames = frames;

    function recordFrame(): void {
      frames.totalFrames++;
      if (frameIsBlankAt(probe.x, probe.y)) {
        frames.blankFrames++;
      }
      const overlay = document.getElementById("reloadOverlay");
      if (overlay !== null) {
        frames.framesWithOverlay++;
        const overlayPixels = [...overlay.querySelectorAll("canvas")].reduce((total, canvas) => total + canvas.width * canvas.height, 0);
        frames.biggestOverlayPixels = Math.max(frames.biggestOverlayPixels, overlayPixels);
      }
      if (frames.running) {
        requestAnimationFrame(recordFrame);
      }
    }
    requestAnimationFrame(recordFrame);
  });

  await sendPdfToViewer(page, pdfPath);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const frames = (await page.evaluate("(() => { window.pdfannotFrames.running = false; return window.pdfannotFrames; })()")) as RecordedFrames & { probeFound: boolean };
  assert.equal(frames.probeFound, true, "the test needs a point in the window that shows a rendered page before the reload");
  return frames;
}

async function openScrolledViewer(zoomValue: string): Promise<Page> {
  const page = await openViewer(twoAuthorsPdf);
  await page.select("#zoomSelect", zoomValue);
  await page.evaluate("document.getElementById('viewerContainer').scrollTop = 1500");
  await new Promise((resolve) => setTimeout(resolve, 800));
  return page;
}

test("a reload never shows a blank page: the old page stays on screen until the new one is drawn", async () => {
  const page = await openScrolledViewer("1.5");

  const frames = await reloadWhileRecordingFrames(page, twoAuthorsPdf);
  await page.close();

  console.log("frames during the reload:", JSON.stringify(frames));
  assert.ok(frames.totalFrames > 20, `only ${frames.totalFrames} frames were recorded`);
  assert.ok(frames.framesWithOverlay > 0, "the old page was never kept on screen");
  assert.equal(frames.blankFrames, 0, `${frames.blankFrames} of ${frames.totalFrames} frames were blank`);
});

test("the copy of the old pages is never bigger than the window, even when zoomed in far", async () => {
  const page = await openScrolledViewer("4");

  const frames = await reloadWhileRecordingFrames(page, twoAuthorsPdf);
  await page.close();

  const windowPixelsOnScreen = frames.windowPixels * frames.pixelsPerCssPixel * frames.pixelsPerCssPixel;
  console.log(`overlay ${frames.biggestOverlayPixels} pixels | window on screen ${Math.round(windowPixelsOnScreen)} pixels | one whole page canvas ${frames.pageCanvasPixels} pixels`);
  assert.ok(frames.framesWithOverlay > 0, "the old page was never kept on screen");
  assert.ok(frames.biggestOverlayPixels > 0);
  assert.ok(frames.biggestOverlayPixels <= windowPixelsOnScreen * 1.1, "the copy is bigger than the window");
  assert.ok(frames.biggestOverlayPixels < frames.pageCanvasPixels, "the copy is not smaller than a whole page, so the test proves nothing");
});

test("every reload frees the previous document, so the memory does not grow with each edit", async () => {
  const page = await openViewer(twoAuthorsPdf);

  for (let reload = 1; reload <= 3; reload++) {
    await sendPdfToViewer(page, twoAuthorsPdf);
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  await page.waitForFunction("window.pdfannotDocuments !== undefined && window.pdfannotDocuments.destroyed >= 3", { timeout: 5000 }).catch(() => undefined);
  const documents = (await page.evaluate("window.pdfannotDocuments")) as { opened: number; destroyed: number } | undefined;
  await page.close();

  console.log("documents:", JSON.stringify(documents));
  assert.ok(documents !== undefined, "the viewer does not count its open documents");
  assert.equal(documents.opened, 4);
  assert.equal(documents.destroyed, 3);
});
