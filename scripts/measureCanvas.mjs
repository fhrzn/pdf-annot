import { execFileSync } from "node:child_process";
import puppeteer from "puppeteer-core";
import { startStaticServer } from "../dist/tests/viewer/staticServer.js";

// Usage: node scripts/measureCanvas.mjs
// Opens a real page of a paper at several zoom levels with several limits for the size of a page image (maxCanvasPixels),
// and prints the size of the images pdf.js drew and the memory of the whole browser, so a limit can be chosen from numbers
const chromePath = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const pdfPath = "src/tests/fixtures/The KnowWhereGraph  A Large‐Scale Geo‐Knowledge Graph for Interdisciplinary Knowledge.pdf";
const pixelLimits = (process.env.PIXEL_LIMITS ?? "33554432,16777216,8388608,4194304").split(",").map(Number);
const zoomValues = ["1", "2", "4"];
const screenScales = [1, 2];
const pageToLookAt = 3;

function readBrowserMemoryMegabytes(browserPid) {
  const rows = execFileSync("ps", ["-A", "-o", "pid=,ppid=,rss="])
    .toString()
    .trim()
    .split("\n")
    .map((line) => line.trim().split(/\s+/).map(Number));
  const browserPids = new Set([browserPid]);
  let foundNewProcess = true;
  while (foundNewProcess) {
    foundNewProcess = false;
    for (const [pid, parentPid] of rows) {
      if (browserPids.has(parentPid) && !browserPids.has(pid)) {
        browserPids.add(pid);
        foundNewProcess = true;
      }
    }
  }
  const totalKilobytes = rows.filter(([pid]) => browserPids.has(pid)).reduce((total, [, , rss]) => total + rss, 0);
  return Math.round(totalKilobytes / 1024);
}

async function measureOnce(serverPort, screenScale, pixelLimit, zoomValue) {
  const browser = await puppeteer.launch({ executablePath: chromePath, headless: true });
  try {
    const page = await browser.newPage();
    // The window is 1200 x 900 on a screen of 1512 x 982, which is a 14 inch MacBook. pdf.js limits a page image by the size of the screen
    const devTools = await page.createCDPSession();
    await devTools.send("Emulation.setDeviceMetricsOverride", {
      width: 1200,
      height: 900,
      deviceScaleFactor: screenScale,
      mobile: false,
      screenWidth: 1512,
      screenHeight: 982,
    });
    const address = `http://localhost:${serverPort}/dist/webview/index.html?maxCanvasPixels=${pixelLimit}&pdf=/${encodeURI(pdfPath)}`;
    await page.goto(address);
    await page.waitForFunction("window.pdfannotState !== undefined", { timeout: 30000 });

    await page.evaluate(
      (zoom, pageNumber) => {
        window.pdfViewer.currentScaleValue = zoom;
        window.pdfViewer.currentPageNumber = pageNumber;
      },
      zoomValue,
      pageToLookAt,
    );
    await new Promise((resolve) => setTimeout(resolve, 4000));

    const canvases = await page.evaluate(() =>
      [...document.querySelectorAll(".page canvas")]
        .filter((canvas) => canvas.width > 0)
        .map((canvas) => ({ pixels: canvas.width * canvas.height, pixelsPerCssPixel: canvas.width / canvas.getBoundingClientRect().width })),
    );
    const totalPixels = canvases.reduce((total, canvas) => total + canvas.pixels, 0);
    const sharpestRatio = Math.max(...canvases.map((canvas) => canvas.pixelsPerCssPixel));
    return {
      canvasCount: canvases.length,
      totalMegapixels: totalPixels / 1e6,
      sharpness: sharpestRatio / screenScale,
      browserMegabytes: readBrowserMemoryMegabytes(browser.process().pid),
    };
  } finally {
    await browser.close();
  }
}

const server = await startStaticServer(".");
try {
  console.log(`page ${pageToLookAt} of the KnowWhereGraph paper, window 1200 x 900 on a screen of 1512 x 982`);
  console.log("sharpness = pixels drawn per screen pixel of the sharpest image on the page (1.00 or more is as sharp as the screen)");
  for (const screenScale of screenScales) {
    for (const zoomValue of zoomValues) {
      console.log(`\nscreen scale ${screenScale}, zoom ${Number(zoomValue) * 100}%`);
      for (const pixelLimit of pixelLimits) {
        const result = await measureOnce(server.port, screenScale, pixelLimit, zoomValue);
        console.log(
          `  limit ${String(pixelLimit).padStart(9)} px | images ${result.canvasCount} | drawn ${result.totalMegapixels.toFixed(1).padStart(5)} MP | sharpness ${result.sharpness.toFixed(2)} | whole browser ${result.browserMegabytes} MB`,
        );
      }
    }
  }
} finally {
  await server.close();
}
