import { execFileSync } from "node:child_process";
import fs from "node:fs";
import puppeteer from "puppeteer-core";
import { startStaticServer } from "../dist/tests/viewer/staticServer.js";

// Usage: node scripts/measureLoad.mjs [runs] [more PDF paths inside the project folder...]
// Sends the same "load" message the extension sends, once for the first open and once for a reload after an edit,
// and prints the viewer timings and the memory of the whole browser (all of its processes)
const runCount = Number(process.argv[2] ?? 5);
const chromePath = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const pdfPaths = [
  "src/tests/fixtures/126014744-fixture.pdf",
  "src/tests/fixtures/The KnowWhereGraph  A Large‐Scale Geo‐Knowledge Graph for Interdisciplinary Knowledge.pdf",
  ...process.argv.slice(3),
];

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

async function sendLoadMessage(page, pdfPath, version) {
  const pdfUrl = `/${encodeURI(pdfPath)}?v=${version}`;
  await page.evaluate((url) => {
    window.pdfannotTimings = undefined;
    window.postMessage({ type: "load", url, sentAt: Date.now() }, "*");
  }, pdfUrl);
  await page.waitForFunction("window.pdfannotTimings !== undefined", { timeout: 60000 });
  return page.evaluate("window.pdfannotTimings");
}

async function measureOnce(serverPort, pdfPath) {
  const browser = await puppeteer.launch({ executablePath: chromePath, headless: true });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1000, height: 900 });
    await page.goto(`http://localhost:${serverPort}/dist/webview/index.html`);
    await page.waitForFunction("window.pdfannotOutbox.some((message) => message.type === 'ready')", { timeout: 20000 });

    const firstOpen = await sendLoadMessage(page, pdfPath, 1);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const reload = await sendLoadMessage(page, pdfPath, 2);
    await new Promise((resolve) => setTimeout(resolve, 2500));

    const heapBytes = (await page.metrics()).JSHeapUsedSize;
    return {
      firstOpen,
      reload,
      mainThreadHeapMegabytes: Math.round(heapBytes / 1024 / 1024),
      browserMemoryMegabytes: readBrowserMemoryMegabytes(browser.process().pid),
    };
  } finally {
    await browser.close();
  }
}

function median(numbers) {
  const sorted = [...numbers].sort((first, second) => first - second);
  return sorted[Math.floor(sorted.length / 2)];
}

function describeTimings(label, timingsList) {
  const pick = (name) => median(timingsList.map((timings) => timings[name]));
  const messageDelayMs = pick("messageDelayMs");
  const firstPageRenderedMs = pick("firstPageRenderedMs");
  console.log(
    `  ${label.padEnd(10)} message ${String(messageDelayMs).padStart(4)} ms | parsed ${String(pick("parsedMs")).padStart(4)} ms | first page ${String(firstPageRenderedMs).padStart(4)} ms | ` +
      `highlights counted ${String(pick("highlightsCountedMs")).padStart(4)} ms | message + first page ${String(messageDelayMs + firstPageRenderedMs).padStart(4)} ms | ` +
      `read at parse ${pick("bytesReadWhenParsed")} of ${pick("fileBytes")} bytes`,
  );
}

const server = await startStaticServer(".");
try {
  console.log(`median of ${runCount} runs, each run in a fresh browser`);
  for (const pdfPath of pdfPaths) {
    const sizeMegabytes = (fs.statSync(pdfPath).size / 1024 / 1024).toFixed(1);
    const runs = [];
    for (let run = 0; run < runCount; run++) {
      runs.push(await measureOnce(server.port, pdfPath));
    }
    console.log(`\n${pdfPath} (${sizeMegabytes} MB)`);
    describeTimings("first open", runs.map((result) => result.firstOpen));
    describeTimings("reload", runs.map((result) => result.reload));
    console.log(
      `  after both loads: main thread JS heap ${median(runs.map((result) => result.mainThreadHeapMegabytes))} MB | whole browser ${median(runs.map((result) => result.browserMemoryMegabytes))} MB`,
    );
  }
} finally {
  await server.close();
}
