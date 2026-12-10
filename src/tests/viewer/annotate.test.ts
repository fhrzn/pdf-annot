import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import puppeteer from "puppeteer-core";
import type { Browser, Page } from "puppeteer-core";
import type { Quad } from "mupdf";
import { addHighlights } from "../../core/annotatePdf.js";
import { addHighlightsFromSelection } from "../../core/annotationEdits.js";
import { findQuote } from "../../core/findQuote.js";
import { listAnnotations } from "../../core/listAnnotations.js";
import { openPdf } from "../../core/openPdf.js";
import { textUnderQuads } from "../../core/textUnderQuads.js";
import type { PageQuad } from "../../shared/geometry.js";
import type { SelectionPart, WebviewToHostMessage } from "../../shared/messages.js";
import { makeRotatedPdfCopy } from "../testHelpers.js";
import { startStaticServer } from "./staticServer.js";
import type { StaticServer } from "./staticServer.js";

const chromePath = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const plainPdf = "src/tests/fixtures/126014744-fixture.pdf";
const twoAuthorsPdf = "src/tests/fixtures/126014744-two-authors-fixture.pdf";
const outputFolder = "dist/viewer-test-output";
const phrase = "Interplay of Color";

let server: StaticServer;
let browser: Browser;

before(async () => {
  assert.ok(fs.existsSync(chromePath), `Chrome not found at ${chromePath}, set CHROME_PATH`);
  fs.mkdirSync(outputFolder, { recursive: true });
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
  await page.goto(`http://localhost:${server.port}/dist/webview/index.html?pdf=/${pdfPath}`);
  await page.waitForFunction("window.pdfannotState !== undefined", { timeout: 20000 });
  await waitForTextLayer(page, 1);
  return page;
}

async function waitForTextLayer(page: Page, pageNumber: number): Promise<void> {
  await page.waitForFunction(`document.querySelector('.page[data-page-number="${pageNumber}"] .textLayer span') !== null`, { timeout: 20000 });
}

async function selectText(page: Page, textToSelect: string, pageNumber = 1): Promise<void> {
  await page.evaluate(
    (text, number) => {
      const textLayer = document.querySelector(`.page[data-page-number="${number}"] .textLayer`)!;
      const walker = document.createTreeWalker(textLayer, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node !== null) {
        const index = (node.textContent ?? "").indexOf(text);
        if (index >= 0) {
          const range = document.createRange();
          range.setStart(node, index);
          range.setEnd(node, index + text.length);
          const selection = window.getSelection()!;
          selection.removeAllRanges();
          selection.addRange(range);
          document.getElementById("viewerContainer")!.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
          return;
        }
        node = walker.nextNode();
      }
      throw new Error(`text not found in the text layer: ${text}`);
    },
    textToSelect,
    pageNumber,
  );
}

async function waitForSelectionToolbar(page: Page): Promise<void> {
  await page.waitForFunction("document.getElementById('selectionToolbar').hidden === false", { timeout: 5000 });
}

async function sentMessages(page: Page, type: string): Promise<WebviewToHostMessage[]> {
  const messages = (await page.evaluate("window.pdfannotOutbox")) as WebviewToHostMessage[];
  return messages.filter((message) => message.type === type);
}

async function lastHighlightMessage(page: Page): Promise<Extract<WebviewToHostMessage, { type: "addHighlight" }>> {
  const messages = await sentMessages(page, "addHighlight");
  assert.ok(messages.length > 0, "no addHighlight message was sent");
  return messages[messages.length - 1] as Extract<WebviewToHostMessage, { type: "addHighlight" }>;
}

function boundingBox(quads: Quad[] | PageQuad[]): { centerX: number; centerY: number; width: number; height: number } {
  const xValues = quads.flatMap((quad) => [quad[0], quad[2], quad[4], quad[6]]);
  const yValues = quads.flatMap((quad) => [quad[1], quad[3], quad[5], quad[7]]);
  const [left, right] = [Math.min(...xValues), Math.max(...xValues)];
  const [top, bottom] = [Math.min(...yValues), Math.max(...yValues)];
  return { centerX: (left + right) / 2, centerY: (top + bottom) / 2, width: right - left, height: bottom - top };
}

function assertSameArea(sentParts: SelectionPart[], expectedQuads: Quad[], label: string): void {
  const sent = boundingBox(sentParts[0].quads);
  const expected = boundingBox(expectedQuads);
  const message = `${label}: sent ${JSON.stringify(sent)} expected ${JSON.stringify(expected)}`;
  console.log(message);
  assert.ok(Math.abs(sent.centerX - expected.centerX) <= 4, `center x, ${message}`);
  assert.ok(Math.abs(sent.centerY - expected.centerY) <= 4, `center y, ${message}`);
  assert.ok(Math.abs(sent.width - expected.width) <= 8, `width, ${message}`);
  assert.ok(Math.abs(sent.height - expected.height) <= 8, `height, ${message}`);
}

function expectedQuadsFor(pdfPath: string, text: string, pageNumber: number): Quad[] {
  return findQuote(openPdf(pdfPath).pdf, text, pageNumber)[0].quads;
}

test("a selection is sent with page coordinates that match the real text position, at different zooms", async () => {
  const expectedQuads = expectedQuadsFor(plainPdf, phrase, 1);
  const page = await openViewer(plainPdf);

  for (const zoomClicks of [0, 2, -2]) {
    const buttonId = zoomClicks < 0 ? "zoomOut" : "zoomIn";
    for (let click = 0; click < Math.abs(zoomClicks); click++) {
      await page.click(`#${buttonId}`);
    }
    await page.waitForFunction("window.pdfViewer.pagesCount > 0");
    await waitForTextLayer(page, 1);
    await new Promise((resolve) => setTimeout(resolve, 600));
    const zoom = await page.evaluate("String(window.pdfViewer.currentScaleValue)");

    await selectText(page, phrase);
    await waitForSelectionToolbar(page);
    await page.click("#selectionHighlight");
    const message = await lastHighlightMessage(page);

    assert.equal(message.parts.length, 1);
    assert.equal(message.parts[0].pageNumber, 1);
    assert.equal(message.parts[0].text, phrase);
    assertSameArea(message.parts, expectedQuads, `zoom ${zoom}`);
  }
  await page.close();
});

test("the highlight made from a selection ends up on exactly the selected text once the host has saved it", async () => {
  const page = await openViewer(plainPdf);
  await selectText(page, phrase);
  await waitForSelectionToolbar(page);
  await page.click("#selectionHighlight");
  const message = await lastHighlightMessage(page);
  await page.close();

  const copyPath = path.join(outputFolder, "saved-from-selection.pdf");
  fs.copyFileSync(plainPdf, copyPath);
  const textUnderSentQuads = textUnderQuads(openPdf(copyPath).pdf.loadPage(0).toStructuredText(""), message.parts[0].quads as Quad[]);
  console.log("text under the quads as sent by the viewer:", JSON.stringify(textUnderSentQuads));

  const added = await addHighlightsFromSelection(copyPath, { parts: message.parts, color: message.color, note: message.note, author: "Test Reader" });
  assert.equal(added[0].text, phrase);
});

test("the color chosen in the toolbar or in the selection toolbar is sent with the highlight", async () => {
  const page = await openViewer(plainPdf);

  await page.click('#colorPicker button[data-color="green"]');
  await selectText(page, phrase);
  await waitForSelectionToolbar(page);
  await page.click("#selectionHighlight");
  assert.equal((await lastHighlightMessage(page)).color, "green");

  await selectText(page, phrase);
  await waitForSelectionToolbar(page);
  await page.click('#selectionToolbar button[data-color="pink"]');
  await page.click("#selectionHighlight");
  assert.equal((await lastHighlightMessage(page)).color, "pink");

  const activeColors = await page.evaluate(() => [...document.querySelectorAll("#colorPicker .active")].map((button) => (button as HTMLElement).dataset.color));
  assert.deepEqual(activeColors, ["pink"]);
  await page.close();
});

test("Highlight + note sends the typed note, and Cancel sends nothing", async () => {
  const page = await openViewer(plainPdf);

  await selectText(page, phrase);
  await waitForSelectionToolbar(page);
  await page.click("#selectionNote");
  await page.type("#selectionNoteText", "this is the key idea");
  await page.click("#selectionNoteSave");
  const message = await lastHighlightMessage(page);
  assert.equal(message.note, "this is the key idea");
  assert.equal(message.parts[0].text, phrase);

  const countBefore = (await sentMessages(page, "addHighlight")).length;
  await selectText(page, phrase);
  await waitForSelectionToolbar(page);
  await page.click("#selectionNote");
  await page.type("#selectionNoteText", "never mind");
  await page.click("#selectionNoteCancel");
  assert.equal((await sentMessages(page, "addHighlight")).length, countBefore);
  assert.equal(await page.evaluate("document.getElementById('selectionToolbar').hidden"), true);
  await page.close();
});

test("auto-highlight is off by default, and when on it highlights as soon as text is selected", async () => {
  const page = await openViewer(plainPdf);
  assert.equal(await page.evaluate("document.getElementById('autoHighlight').checked"), false);

  await selectText(page, phrase);
  await waitForSelectionToolbar(page);
  assert.equal((await sentMessages(page, "addHighlight")).length, 0, "nothing may be sent before a button is clicked");
  await page.keyboard.press("Escape");

  await page.click('#colorPicker button[data-color="orange"]');
  await page.click("#autoHighlight");
  await selectText(page, phrase);
  await page.waitForFunction("window.pdfannotOutbox.some((message) => message.type === 'addHighlight')", { timeout: 5000 });
  const message = await lastHighlightMessage(page);
  assert.equal(message.color, "orange");
  assert.equal(message.note, "");
  assert.equal(message.parts[0].text, phrase);
  assert.equal(await page.evaluate("document.getElementById('selectionToolbar').hidden"), true);
  assert.equal(await page.evaluate("window.getSelection().isCollapsed"), true);
  await page.close();
});

test("a selection that runs over several lines gives one rectangle per line", async () => {
  const page = await openViewer(plainPdf);
  await page.evaluate(() => {
    const textLayer = document.querySelector('.page[data-page-number="1"] .textLayer')!;
    const walker = document.createTreeWalker(textLayer, NodeFilter.SHOW_TEXT);
    const nodes: Node[] = [];
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      nodes.push(node);
    }
    const first = nodes.find((node) => (node.textContent ?? "").includes("This study introduces"))!;
    const last = nodes.find((node) => (node.textContent ?? "").includes("framework that explores"))!;
    const range = document.createRange();
    range.setStart(first, (first.textContent ?? "").indexOf("This study introduces"));
    range.setEnd(last, (last.textContent ?? "").length);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.getElementById("viewerContainer")!.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });
  await waitForSelectionToolbar(page);
  await page.click("#selectionHighlight");
  const message = await lastHighlightMessage(page);
  await page.close();

  console.log("lines in the selection:", message.parts[0].quads.length, "| text:", JSON.stringify(message.parts[0].text));
  assert.ok(message.parts[0].quads.length >= 2);
  assert.ok(message.parts[0].text.startsWith("This study introduces"));
  const tops = message.parts[0].quads.map((quad) => quad[1]);
  assert.deepEqual([...tops].sort((first, second) => first - second), tops, "lines must be in order from top to bottom");
});

test("a selection over two pages is split into one part per page", async () => {
  const page = await openViewer(plainPdf);
  await page.evaluate("document.querySelector('.page[data-page-number=\"2\"]').scrollIntoView()");
  await page.evaluate("document.getElementById('viewerContainer').scrollTop -= 500");
  await waitForTextLayer(page, 2);
  await page.evaluate(() => {
    const lastNodeOf = (pageNumber: number, which: "first" | "last") => {
      const textLayer = document.querySelector(`.page[data-page-number="${pageNumber}"] .textLayer`)!;
      const walker = document.createTreeWalker(textLayer, NodeFilter.SHOW_TEXT);
      const nodes: Node[] = [];
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        if ((node.textContent ?? "").trim() !== "") {
          nodes.push(node);
        }
      }
      return which === "first" ? nodes[0] : nodes[nodes.length - 1];
    };
    const start = lastNodeOf(1, "last");
    const end = lastNodeOf(2, "first");
    const range = document.createRange();
    range.setStart(start, 0);
    range.setEnd(end, (end.textContent ?? "").length);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.getElementById("viewerContainer")!.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });
  await waitForSelectionToolbar(page);
  await page.click("#selectionHighlight");
  const message = await lastHighlightMessage(page);
  await page.close();

  assert.deepEqual(
    message.parts.map((part) => part.pageNumber),
    [1, 2],
  );
});

test("on rotated pages the sent coordinates match the real text position and the saved highlight is on the text", async () => {
  for (const degrees of [90, 180, 270]) {
    const rotatedPath = makeRotatedPdfCopy(outputFolder, degrees);
    const expectedQuads = expectedQuadsFor(rotatedPath, phrase, 1);
    const page = await openViewer(rotatedPath);

    await selectText(page, phrase);
    await waitForSelectionToolbar(page);
    await page.click("#selectionHighlight");
    const message = await lastHighlightMessage(page);
    await page.close();

    assertSameArea(message.parts, expectedQuads, `rotation ${degrees}`);
    const added = await addHighlightsFromSelection(rotatedPath, { parts: message.parts, color: "yellow", note: "", author: "Test Reader" });
    assert.equal(added[0].text, phrase, `rotation ${degrees}`);
  }
});

test("the sidebar lists the annotations and clicking one scrolls to it", async () => {
  const withLaterPage = path.join(outputFolder, "sidebar.pdf");
  await addHighlights({ inputPath: twoAuthorsPdf, outputPath: withLaterPage, quote: "color", pageNumber: 12, matchNumber: 1, note: "far away note", author: "claude", highlightAll: false });
  const items = listAnnotations(openPdf(withLaterPage).pdf);
  assert.equal(items.length, 5);

  const page = await openViewer(withLaterPage);
  assert.equal(await page.evaluate("getComputedStyle(document.getElementById('sidebar')).display"), "none");
  await page.click("#sidebarToggle");
  assert.equal(await page.evaluate("getComputedStyle(document.getElementById('sidebar')).display"), "block");

  await page.evaluate((listed) => window.postMessage({ type: "annotations", items: listed }, "*"), items as never);
  await page.waitForFunction("document.querySelectorAll('.sidebarItem').length === 5");
  const rows = await page.evaluate(() => [...document.querySelectorAll(".sidebarItem")].map((row) => (row as HTMLElement).innerText.replace(/\s+/g, " ")));
  console.log("sidebar rows:", JSON.stringify(rows));
  assert.ok(rows[0].includes("p.1") && rows[0].includes("Affandy") && rows[0].includes("Interplay of Color") && rows[0].includes("human note: key idea"));
  assert.ok(rows[4].includes("p.12") && rows[4].includes("far away note"));

  const scrollBefore = (await page.evaluate("document.getElementById('viewerContainer').scrollTop")) as number;
  await page.click(".sidebarItem:last-child");
  await new Promise((resolve) => setTimeout(resolve, 600));
  const after = (await page.evaluate(() => ({
    scrollTop: document.getElementById("viewerContainer")!.scrollTop,
    currentPage: (window as unknown as { pdfViewer: { currentPageNumber: number } }).pdfViewer.currentPageNumber,
  }))) as { scrollTop: number; currentPage: number };
  await page.close();

  console.log("scroll before", scrollBefore, "after", after);
  assert.ok(scrollBefore < 100);
  assert.ok(after.scrollTop > 5000, "the viewer must have scrolled down to page 12");
  assert.equal(after.currentPage, 12);
});

test("undo and redo are buttons and keyboard shortcuts, and follow the history state sent by the host", async () => {
  const page = await openViewer(plainPdf);
  assert.equal(await page.evaluate("document.getElementById('undo').disabled"), true);
  assert.equal(await page.evaluate("document.getElementById('redo').disabled"), true);

  await page.evaluate(() => window.postMessage({ type: "historyState", canUndo: true, canRedo: false }, "*"));
  await page.waitForFunction("document.getElementById('undo').disabled === false");
  assert.equal(await page.evaluate("document.getElementById('redo').disabled"), true);

  await page.evaluate(() => window.postMessage({ type: "historyState", canUndo: true, canRedo: true }, "*"));
  await page.waitForFunction("document.getElementById('redo').disabled === false");

  await page.click("#undo");
  await page.click("#redo");
  await page.keyboard.down("Control");
  await page.keyboard.press("z");
  await page.keyboard.down("Shift");
  await page.keyboard.press("z");
  await page.keyboard.up("Shift");
  await page.keyboard.press("y");
  await page.keyboard.up("Control");

  const types = ((await sentMessages(page, "undo")).concat(await sentMessages(page, "redo")) as { type: string }[]).map((message) => message.type);
  assert.equal(types.filter((type) => type === "undo").length, 2, "undo button and Ctrl+Z");
  assert.equal(types.filter((type) => type === "redo").length, 3, "redo button, Ctrl+Shift+Z and Ctrl+Y");
  await page.close();
});

test("the selection toolbar closes on Escape and when clicking elsewhere, and tiny selections are ignored", async () => {
  const page = await openViewer(plainPdf);

  await selectText(page, phrase);
  await waitForSelectionToolbar(page);
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate("document.getElementById('selectionToolbar').hidden"), true);

  await selectText(page, phrase);
  await waitForSelectionToolbar(page);
  await page.mouse.click(5, 500);
  assert.equal(await page.evaluate("document.getElementById('selectionToolbar').hidden"), true);

  await selectText(page, "I");
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(await page.evaluate("document.getElementById('selectionToolbar').hidden"), true, "one character is too little to highlight");
  await page.close();
});

test("highlights made by selecting text in the viewer are saved into a PDF that other readers can show (file for the Preview check)", async () => {
  const previewCheckPath = path.join(outputFolder, "preview-check.pdf");
  fs.copyFileSync(plainPdf, previewCheckPath);
  const page = await openViewer(plainPdf);

  async function pickColor(colorName: string): Promise<void> {
    await page.click(`#colorPicker button[data-color="${colorName}"]`);
  }

  async function highlightSelection(note: string): Promise<void> {
    await waitForSelectionToolbar(page);
    if (note === "") {
      await page.click("#selectionHighlight");
    } else {
      await page.click("#selectionNote");
      await page.type("#selectionNoteText", note);
      await page.click("#selectionNoteSave");
    }
  }

  await pickColor("green");
  await selectText(page, phrase);
  await highlightSelection("");

  await pickColor("pink");
  await selectText(page, "Culture-Color-Emotion-Tourism");
  await highlightSelection("the model that is introduced");

  await pickColor("orange");
  await page.evaluate(() => {
    const textLayer = document.querySelector('.page[data-page-number="1"] .textLayer')!;
    const walker = document.createTreeWalker(textLayer, NodeFilter.SHOW_TEXT);
    const nodes: Node[] = [];
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      nodes.push(node);
    }
    const first = nodes.find((node) => (node.textContent ?? "").includes("Survey findings indicate"))!;
    const last = nodes.find((node) => (node.textContent ?? "").includes("respondents acknowledged"))!;
    const range = document.createRange();
    range.setStart(first, (first.textContent ?? "").indexOf("Survey findings indicate"));
    range.setEnd(last, (last.textContent ?? "").length);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.getElementById("viewerContainer")!.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });
  await highlightSelection("78% of respondents");

  const messages = (await sentMessages(page, "addHighlight")) as Extract<WebviewToHostMessage, { type: "addHighlight" }>[];
  await page.close();
  assert.equal(messages.length, 3);

  for (const message of messages) {
    await addHighlightsFromSelection(previewCheckPath, { parts: message.parts, color: message.color, note: message.note, author: "Viewer Test" });
  }

  const saved = listAnnotations(openPdf(previewCheckPath).pdf);
  console.log("saved highlights:", JSON.stringify(saved.map((item) => ({ color: item.color, note: item.note, text: item.text.slice(0, 60) }))));
  console.log("file for the Preview check:", path.resolve(previewCheckPath));
  assert.equal(saved.length, 3);
  assert.equal(saved[0].text, phrase);
  assert.equal(saved[1].text, "Culture-Color-Emotion-Tourism");
  assert.ok(saved[2].text.startsWith("Survey findings indicate"), saved[2].text);
  assert.ok(saved[2].text.includes("respondents acknowledged"), saved[2].text);
  assert.deepEqual(
    saved.map((item) => item.author),
    ["Viewer Test", "Viewer Test", "Viewer Test"],
  );
  assert.deepEqual(
    saved.map((item) => item.note),
    ["", "the model that is introduced", "78% of respondents"],
  );
});

async function openViewerWithSidebarItems(pdfPath: string): Promise<{ page: Page; items: ReturnType<typeof listAnnotations> }> {
  const items = listAnnotations(openPdf(pdfPath).pdf);
  const page = await openViewer(pdfPath);
  await page.evaluate((listed) => window.postMessage({ type: "annotations", items: listed }, "*"), items as never);
  await page.waitForFunction(`document.querySelectorAll('.sidebarItem').length === ${items.length}`);
  return { page, items };
}

async function screenPointOfQuad(page: Page, quad: number[]): Promise<{ x: number; y: number }> {
  return (await page.evaluate(
    (quadValues) => {
      const textLayer = document.querySelector('.page[data-page-number="1"] .textLayer') as HTMLElement;
      const box = textLayer.getBoundingClientRect();
      const viewport = (window as unknown as { pdfViewer: { getPageView(index: number): { viewport: { scale: number; width: number } } } }).pdfViewer.getPageView(0).viewport;
      const zoom = viewport.scale * (box.width / viewport.width);
      const middleX = (quadValues[0] + quadValues[2]) / 2;
      const middleY = (quadValues[1] + quadValues[5]) / 2;
      return { x: box.left + middleX * zoom, y: box.top + middleY * zoom };
    },
    quad as never,
  )) as { x: number; y: number };
}

async function clickMiddleOfHighlight(page: Page, quad: number[]): Promise<void> {
  const screenPoint = await screenPointOfQuad(page, quad);
  await page.mouse.click(screenPoint.x, screenPoint.y);
}

test("clicking a highlight opens a popup with its note, and Save note sends the changed note", async () => {
  const { page, items } = await openViewerWithSidebarItems(twoAuthorsPdf);
  const clicked = items[0];

  await clickMiddleOfHighlight(page, clicked.quads[0]);
  await page.waitForFunction("document.getElementById('highlightPopup').hidden === false", { timeout: 5000 });
  const shownNote = await page.evaluate("document.getElementById('highlightPopupNote').value");
  assert.equal(shownNote, clicked.note);
  await page.screenshot({ path: path.join(outputFolder, "highlight-popup.png") });

  await page.type("#highlightPopupNote", " and more");
  await page.click("#highlightPopupSave");
  const messages = (await sentMessages(page, "updateNote")) as Extract<WebviewToHostMessage, { type: "updateNote" }>[];
  const popupHiddenAfterSave = await page.evaluate("document.getElementById('highlightPopup').hidden");
  await page.close();

  assert.equal(messages.length, 1);
  assert.equal(messages[0].target.id, clicked.id);
  assert.equal(messages[0].target.pageNumber, clicked.pageNumber);
  assert.equal(messages[0].note, `${clicked.note} and more`.trim());
  assert.equal(popupHiddenAfterSave, true);
});

test("the Delete button in the popup sends a delete for that highlight", async () => {
  const { page, items } = await openViewerWithSidebarItems(twoAuthorsPdf);

  await clickMiddleOfHighlight(page, items[0].quads[0]);
  await page.waitForFunction("document.getElementById('highlightPopup').hidden === false", { timeout: 5000 });
  await page.click("#highlightPopupDelete");
  const messages = (await sentMessages(page, "deleteHighlight")) as Extract<WebviewToHostMessage, { type: "deleteHighlight" }>[];
  await page.close();

  assert.equal(messages.length, 1);
  assert.equal(messages[0].target.pageNumber, items[0].pageNumber);
  assert.deepEqual(messages[0].target.bounds, items[0].bounds);
});

test("the popup closes on Escape, and clicking text that is not highlighted opens nothing", async () => {
  const { page, items } = await openViewerWithSidebarItems(twoAuthorsPdf);

  await clickMiddleOfHighlight(page, items[0].quads[0]);
  await page.waitForFunction("document.getElementById('highlightPopup').hidden === false", { timeout: 5000 });
  await page.keyboard.press("Escape");
  const hiddenAfterEscape = await page.evaluate("document.getElementById('highlightPopup').hidden");

  const unmarkedBox = (await page.evaluate("(() => { const box = document.querySelector('.page[data-page-number=\"1\"]').getBoundingClientRect(); return { x: box.left + 20, y: box.bottom - 20 }; })()")) as { x: number; y: number };
  await page.mouse.click(unmarkedBox.x, unmarkedBox.y);
  await new Promise((resolve) => setTimeout(resolve, 200));
  const hiddenAfterOtherClick = await page.evaluate("document.getElementById('highlightPopup').hidden");
  await page.close();

  assert.equal(hiddenAfterEscape, true);
  assert.equal(hiddenAfterOtherClick, true);
});

test("each highlight in the sidebar has a delete button that deletes only that highlight, without scrolling", async () => {
  const { page, items } = await openViewerWithSidebarItems(twoAuthorsPdf);
  await page.click("#sidebarToggle");

  const deleteButtons = await page.evaluate("document.querySelectorAll('.sidebarItem .deleteButton').length");
  assert.equal(deleteButtons, items.length);

  await page.click(".sidebarItem:nth-child(2) .deleteButton");
  const messages = (await sentMessages(page, "deleteHighlight")) as Extract<WebviewToHostMessage, { type: "deleteHighlight" }>[];
  await page.close();

  const itemsInReadingOrder = [...items].sort((first, second) => first.pageNumber - second.pageNumber || first.bounds[1] - second.bounds[1]);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].target.id, itemsInReadingOrder[1].id);
  assert.deepEqual(messages[0].target.bounds, itemsInReadingOrder[1].bounds);
});

test("the sidebar can sort the annotations by date, and keeps the order when the list is sent again", async () => {
  const { page, items } = await openViewerWithSidebarItems(twoAuthorsPdf);
  await page.click("#sidebarToggle");

  // The highlights in this file were made by another tool and have no id, so each one gets an id here
  const itemsInReadingOrder = [...items]
    .sort((first, second) => first.pageNumber - second.pageNumber || first.bounds[1] - second.bounds[1])
    .map((item, index) => ({ ...item, id: `item-${index}` }));
  const readingIds = itemsInReadingOrder.map((item) => item.id);
  assert.ok(readingIds.length >= 3, "the test needs at least 3 annotations");

  // The second annotation in reading order was changed last, the third has no date, the others have older dates
  const datedItems = itemsInReadingOrder.map((item, index) => {
    if (index === 1) {
      return { ...item, created: "2026-11-01T10:00:00.000Z", modified: "2026-12-09T10:00:00.000Z" };
    }
    if (index === 2) {
      return { ...item, created: "", modified: "" };
    }
    return { ...item, created: `2026-12-0${index + 1}T10:00:00.000Z`, modified: "" };
  });
  await page.evaluate((listed) => window.postMessage({ type: "annotations", items: listed }, "*"), datedItems as never);
  await page.waitForFunction("document.querySelector('.sidebarItem').dataset.annotationId === 'item-0'");

  const readRowIds = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".sidebarItem")].map((row) => row.dataset.annotationId));

  assert.deepEqual(await readRowIds(), readingIds, "the default order is the reading order");

  await page.select("#sidebarSort", "newest");
  const newestIds = await readRowIds();
  await page.select("#sidebarSort", "oldest");
  const oldestIds = await readRowIds();

  // The list is drawn again from scratch, so the first row on screen becomes a new element
  await page.evaluate((listed) => {
    (window as any).rowBeforeRefresh = document.querySelector(".sidebarItem");
    window.postMessage({ type: "annotations", items: listed }, "*");
  }, datedItems as never);
  await page.waitForFunction("document.querySelector('.sidebarItem') !== window.rowBeforeRefresh");
  const oldestIdsAfterRefresh = await readRowIds();
  await page.close();

  console.log("reading:", JSON.stringify(readingIds));
  console.log("newest: ", JSON.stringify(newestIds));
  console.log("oldest: ", JSON.stringify(oldestIds));

  const withoutDate = readingIds[2];
  assert.equal(newestIds[0], readingIds[1], "the annotation changed last comes first");
  assert.equal(newestIds[newestIds.length - 1], withoutDate, "the annotation with no date comes last");
  assert.equal(oldestIds[oldestIds.length - 1], withoutDate, "the annotation with no date comes last in the other order too");
  assert.equal(oldestIds[oldestIds.length - 2], readingIds[1], "the annotation changed last is the last one that has a date");
  assert.deepEqual(oldestIdsAfterRefresh, oldestIds, "the order stays when the list is refreshed");
});

test("the sidebar shows when an annotation was added or last changed", async () => {
  const withDates = path.join(outputFolder, "with-dates.pdf");
  await addHighlights({ inputPath: plainPdf, outputPath: withDates, quote: phrase, pageNumber: 1, note: "dated", author: "claude", highlightAll: false });
  const { page } = await openViewerWithSidebarItems(withDates);
  await page.click("#sidebarToggle");

  const metaText = (await page.evaluate("document.querySelector('.sidebarItem .meta').innerText")) as string;
  const timesText = (await page.evaluate("document.querySelector('.sidebarItem .times').innerText")) as string;
  await page.close();

  console.log("sidebar meta:", metaText, "| times:", timesText);
  assert.equal(metaText, "p.1 · claude");
  assert.match(timesText, /^Added .*\d{4}/);
});

test("the popup of an existing highlight shows the color options with the current color marked, and a click on another color sends it", async () => {
  const { page, items } = await openViewerWithSidebarItems(twoAuthorsPdf);
  const clicked = items[0];

  await clickMiddleOfHighlight(page, clicked.quads[0]);
  await page.waitForFunction("document.getElementById('highlightPopup').hidden === false", { timeout: 5000 });
  const swatchColors = (await page.evaluate("[...document.querySelectorAll('#highlightPopup .swatch')].map((swatch) => swatch.dataset.color)")) as string[];
  const activeColors = (await page.evaluate("[...document.querySelectorAll('#highlightPopup .swatch.active')].map((swatch) => swatch.dataset.color)")) as string[];
  await page.screenshot({ path: path.join(outputFolder, "highlight-popup-colors.png") });

  await page.type("#highlightPopupNote", " typed");
  await page.click("#highlightPopup .swatch[data-color='green']");
  const colorMessages = (await sentMessages(page, "updateColor")) as Extract<WebviewToHostMessage, { type: "updateColor" }>[];
  const noteMessages = (await sentMessages(page, "updateNote")) as Extract<WebviewToHostMessage, { type: "updateNote" }>[];
  const popupHidden = await page.evaluate("document.getElementById('highlightPopup').hidden");
  await page.close();

  assert.deepEqual(swatchColors, ["yellow", "green", "blue", "pink", "orange"]);
  assert.deepEqual(activeColors, ["yellow"]);
  assert.equal(colorMessages.length, 1);
  assert.equal(colorMessages[0].target.id, clicked.id);
  assert.equal(colorMessages[0].color, "green");
  assert.equal(noteMessages.length, 1);
  assert.equal(noteMessages[0].note, `${clicked.note} typed`);
  assert.equal(popupHidden, true);
});

test("clicking the color that is already set sends nothing", async () => {
  const { page, items } = await openViewerWithSidebarItems(twoAuthorsPdf);

  await clickMiddleOfHighlight(page, items[0].quads[0]);
  await page.waitForFunction("document.getElementById('highlightPopup').hidden === false", { timeout: 5000 });
  await page.click("#highlightPopup .swatch[data-color='yellow']");
  const colorMessages = await sentMessages(page, "updateColor");
  const noteMessages = await sentMessages(page, "updateNote");
  await page.close();

  assert.equal(colorMessages.length, 0);
  assert.equal(noteMessages.length, 0);
});

async function cursorUnderMouse(page: Page): Promise<string> {
  return (await page.evaluate("getComputedStyle(document.elementFromPoint(window.pdfannotMouse.x, window.pdfannotMouse.y)).cursor")) as string;
}

async function moveMouseTo(page: Page, point: { x: number; y: number }): Promise<void> {
  await page.evaluate((mousePoint) => ((window as unknown as { pdfannotMouse: unknown }).pdfannotMouse = mousePoint), point);
  await page.mouse.move(point.x, point.y);
}

test("the mouse shows a hand over every highlight, with or without a note, and not over other text", async () => {
  const withoutNote = path.join(outputFolder, "no-note.pdf");
  await addHighlights({ inputPath: twoAuthorsPdf, outputPath: withoutNote, quote: "survey-based", pageNumber: 1, note: "", author: "claude", highlightAll: false });
  const { page, items } = await openViewerWithSidebarItems(withoutNote);
  const highlightWithNote = items.find((item) => item.note !== "")!;
  const highlightWithoutNote = items.find((item) => item.note === "")!;

  await moveMouseTo(page, await screenPointOfQuad(page, highlightWithNote.quads[0]));
  const overHighlightWithNote = await cursorUnderMouse(page);
  await moveMouseTo(page, await screenPointOfQuad(page, highlightWithoutNote.quads[0]));
  const overHighlightWithoutNote = await cursorUnderMouse(page);
  const unmarkedPoint = (await page.evaluate("(() => { const box = document.querySelector('.page[data-page-number=\"1\"]').getBoundingClientRect(); return { x: box.left + 250, y: box.top + 640 }; })()")) as { x: number; y: number };
  await moveMouseTo(page, unmarkedPoint);
  const overUnmarkedText = await cursorUnderMouse(page);
  await page.close();

  console.log("cursor | highlight with note:", overHighlightWithNote, "| highlight without note:", overHighlightWithoutNote, "| unmarked text:", overUnmarkedText);
  assert.equal(overHighlightWithNote, "pointer");
  assert.equal(overHighlightWithoutNote, "pointer");
  assert.notEqual(overUnmarkedText, "pointer");
});

test("the toolbar and the sidebar use icons for undo, redo, the annotation list and delete", async () => {
  const { page } = await openViewerWithSidebarItems(twoAuthorsPdf);

  const iconInfo = (await page.evaluate(() => {
    const describe = (selector: string) => {
      const element = document.querySelector(selector) as HTMLElement;
      return { hasSvg: element.querySelector("svg") !== null, text: element.textContent!.trim(), title: element.title };
    };
    return { undo: describe("#undo"), redo: describe("#redo"), list: describe("#sidebarToggle"), trash: describe(".sidebarItem .deleteButton") };
  })) as Record<string, { hasSvg: boolean; text: string; title: string }>;
  await page.click("#sidebarToggle");
  await page.screenshot({ path: path.join(outputFolder, "icons.png"), clip: { x: 0, y: 0, width: 1000, height: 160 } });
  await page.close();

  for (const [name, info] of Object.entries(iconInfo)) {
    assert.equal(info.hasSvg, true, `${name} must show an icon`);
    assert.equal(info.text, "", `${name} must not show text`);
    assert.notEqual(info.title, "", `${name} needs a tooltip`);
  }
});

test("the sidebar and the popup show when a highlight was added, when it was edited, or that no date is saved", async () => {
  const withEditedNote = path.join(outputFolder, "edited-note.pdf");
  await addHighlights({ inputPath: twoAuthorsPdf, outputPath: withEditedNote, quote: "survey-based", pageNumber: 1, note: "first", author: "claude", highlightAll: false });
  const items = listAnnotations(openPdf(withEditedNote).pdf);
  const datedItem = items.find((item) => item.note === "first")!;
  const editedItem = { ...datedItem, id: "edited", modified: "2030-01-02T10:00:00.000Z" };
  const { page } = await openViewerWithSidebarItems(twoAuthorsPdf);
  await page.evaluate((listed) => window.postMessage({ type: "annotations", items: listed }, "*"), [...items, editedItem] as never);
  await page.waitForFunction(`document.querySelectorAll('.sidebarItem').length === ${items.length + 1}`);

  const timesTexts = (await page.evaluate("[...document.querySelectorAll('.sidebarItem .times')].map((element) => element.innerText)")) as string[];
  await clickMiddleOfHighlight(page, items.find((item) => item.note.startsWith("human"))!.quads[0]);
  await page.waitForFunction("document.getElementById('highlightPopup').hidden === false", { timeout: 5000 });
  const popupText = (await page.evaluate("document.getElementById('highlightPopup').innerText")) as string;
  await page.close();

  console.log("times in the sidebar:", JSON.stringify(timesTexts));
  assert.equal(timesTexts.filter((text) => text === "No date saved").length, items.length - 1);
  assert.equal(timesTexts.filter((text) => /^Added .* · edited .*2030/.test(text)).length, 1);
  assert.equal(timesTexts.filter((text) => /^Added [^·]*$/.test(text) && text !== "No date saved").length, 1);
  assert.match(popupText, /No date saved/);
});

async function readToolbarState(page: Page): Promise<{ zoomValue: string; zoomLabel: string; scale: number; pageText: string; currentPage: number }> {
  return (await page.evaluate(() => {
    const select = document.getElementById("zoomSelect") as HTMLSelectElement;
    const viewer = (window as unknown as { pdfViewer: { currentScale: number; currentPageNumber: number } }).pdfViewer;
    return {
      zoomValue: select.value,
      zoomLabel: select.selectedOptions[0].textContent!,
      scale: viewer.currentScale,
      pageText: (document.getElementById("pageInput") as HTMLInputElement).value,
      currentPage: viewer.currentPageNumber,
    };
  })) as { zoomValue: string; zoomLabel: string; scale: number; pageText: string; currentPage: number };
}

test("the toolbar shows the zoom as a percentage, with a list of zoom options to choose from", async () => {
  const page = await openViewer(plainPdf);

  const atStart = await readToolbarState(page);
  const optionLabels = (await page.evaluate("[...document.querySelectorAll('#zoomSelect option')].filter((option) => !option.hidden).map((option) => option.textContent)")) as string[];

  await page.select("#zoomSelect", "1.5");
  const afterChoosing150 = await readToolbarState(page);
  await page.click("#zoomIn");
  const afterZoomIn = await readToolbarState(page);
  await page.select("#zoomSelect", "page-fit");
  const afterFitPage = await readToolbarState(page);
  await page.screenshot({ path: path.join(outputFolder, "toolbar.png"), clip: { x: 0, y: 0, width: 1000, height: 60 } });
  await page.close();

  console.log("zoom label at start:", atStart.zoomLabel, "| after zoom in:", afterZoomIn.zoomLabel, "| fit page:", afterFitPage.zoomLabel);
  assert.equal(atStart.zoomValue, "page-width");
  assert.match(atStart.zoomLabel, /^Fit width \(\d+%\)$/);
  assert.deepEqual(optionLabels.slice(0, 2), ["Fit width (" + atStart.zoomLabel.match(/\d+/)![0] + "%)", "Fit page"]);
  assert.ok(optionLabels.includes("100%") && optionLabels.includes("200%"));
  assert.equal(afterChoosing150.scale, 1.5);
  assert.equal(afterChoosing150.zoomLabel, "150%");
  assert.equal(afterZoomIn.zoomValue, "custom");
  assert.equal(afterZoomIn.zoomLabel, `${Math.round(afterZoomIn.scale * 100)}%`);
  assert.ok(afterZoomIn.scale > 1.5);
  assert.equal(afterFitPage.zoomValue, "page-fit");
  assert.match(afterFitPage.zoomLabel, /^Fit page \(\d+%\)$/);
});

test("the page box shows the page, the arrow buttons turn the page, and a typed page number jumps there", async () => {
  const page = await openViewer(plainPdf);

  const atStart = await readToolbarState(page);
  const pageCountText = await page.evaluate("document.getElementById('pageCount').textContent");
  const menuHiddenAtStart = await page.evaluate("document.getElementById('pageMenu').hidden");
  const previousDisabledAtStart = await page.evaluate("document.getElementById('pagePrevious').disabled");

  await page.click("#pageNext");
  await page.waitForFunction("window.pdfViewer.currentPageNumber === 2");
  const afterNext = await readToolbarState(page);
  await page.click("#pagePrevious");
  await page.waitForFunction("window.pdfViewer.currentPageNumber === 1");

  await page.click("#pageInput");
  const boxEmptyWhileTyping = await page.evaluate("document.getElementById('pageInput').value");
  const menuItemsWhenOpen = await page.evaluate("document.querySelectorAll('#pageMenu .pageMenuItem').length");
  await page.screenshot({ path: path.join(outputFolder, "page-menu.png"), clip: { x: 0, y: 0, width: 1000, height: 320 } });
  await page.type("#pageInput", "7");
  await page.keyboard.press("Enter");
  await page.waitForFunction("window.pdfViewer.currentPageNumber === 7");
  const afterTyping = await readToolbarState(page);

  await page.click("#pageInput");
  await page.type("#pageInput", "500");
  await page.keyboard.press("Enter");
  await page.waitForFunction("window.pdfViewer.currentPageNumber === 19");
  const nextDisabledAtEnd = await page.evaluate("document.getElementById('pageNext').disabled");

  await page.click("#pageInput");
  await page.click("#pageMenu .pageMenuItem[data-page='3']");
  await page.waitForFunction("window.pdfViewer.currentPageNumber === 3");
  const afterChoosingFromList = await readToolbarState(page);
  const menuHiddenAfterChoosing = await page.evaluate("document.getElementById('pageMenu').hidden");

  await page.click("#pageInput");
  await page.keyboard.press("Escape");
  const menuHiddenAfterEscape = await page.evaluate("document.getElementById('pageMenu').hidden");

  await page.click("#pageInput");
  await page.type("#pageInput", "abc");
  await page.keyboard.press("Enter");
  const afterNonsense = await readToolbarState(page);
  await page.close();

  assert.equal(atStart.pageText, "1");
  assert.equal(pageCountText, "/ 19");
  assert.equal(menuHiddenAtStart, true);
  assert.equal(menuItemsWhenOpen, 19);
  assert.equal(previousDisabledAtStart, true);
  assert.equal(afterNext.pageText, "2");
  assert.equal(boxEmptyWhileTyping, "");
  assert.equal(afterTyping.pageText, "7");
  assert.equal(nextDisabledAtEnd, true);
  assert.equal(afterChoosingFromList.pageText, "3");
  assert.equal(menuHiddenAfterChoosing, true);
  assert.equal(menuHiddenAfterEscape, true);
  assert.equal(afterNonsense.currentPage, 3);
  assert.equal(afterNonsense.pageText, "3");
});

test("the left and right arrow keys turn the page, except while typing or when the page can be scrolled sideways", async () => {
  const page = await openViewer(plainPdf);

  await page.keyboard.press("ArrowRight");
  await page.waitForFunction("window.pdfViewer.currentPageNumber === 2");
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction("window.pdfViewer.currentPageNumber === 3");
  await page.keyboard.press("ArrowLeft");
  await page.waitForFunction("window.pdfViewer.currentPageNumber === 2");

  await page.click("#pageInput");
  await page.keyboard.press("ArrowRight");
  await new Promise((resolve) => setTimeout(resolve, 300));
  const whileTyping = (await readToolbarState(page)).currentPage;
  await page.keyboard.press("Escape");
  await page.evaluate("document.activeElement.blur()");

  await page.select("#zoomSelect", "4");
  await new Promise((resolve) => setTimeout(resolve, 500));
  await page.keyboard.press("ArrowRight");
  await new Promise((resolve) => setTimeout(resolve, 300));
  const whenZoomedWide = (await readToolbarState(page)).currentPage;
  await page.close();

  assert.equal(whileTyping, 2);
  assert.equal(whenZoomedWide, 2);
});

test("Command or Control with the scroll wheel zooms in and out, and a plain scroll does not", async () => {
  const page = await openViewer(plainPdf);

  async function scrollWheel(deltaY: number, modifier: "ctrlKey" | "metaKey" | "none"): Promise<{ scale: number; wasPrevented: boolean }> {
    return (await page.evaluate(
      (wheelDeltaY, key) => {
        const container = document.getElementById("viewerContainer")!;
        const wheelEvent = new WheelEvent("wheel", { deltaY: wheelDeltaY, ctrlKey: key === "ctrlKey", metaKey: key === "metaKey", clientX: 300, clientY: 300, bubbles: true, cancelable: true });
        container.dispatchEvent(wheelEvent);
        return { scale: (window as unknown as { pdfViewer: { currentScale: number } }).pdfViewer.currentScale, wasPrevented: wheelEvent.defaultPrevented };
      },
      deltaY,
      modifier,
    )) as { scale: number; wasPrevented: boolean };
  }

  const startScale = (await readToolbarState(page)).scale;
  const plain = await scrollWheel(-100, "none");
  const zoomedInWithCtrl = await scrollWheel(-100, "ctrlKey");
  const zoomedInWithCommand = await scrollWheel(-100, "metaKey");
  const zoomedOut = await scrollWheel(100, "ctrlKey");
  const afterWheel = await readToolbarState(page);
  await page.close();

  console.log("scale | start", startScale, "plain", plain.scale, "ctrl in", zoomedInWithCtrl.scale, "cmd in", zoomedInWithCommand.scale, "ctrl out", zoomedOut.scale);
  assert.equal(plain.scale, startScale);
  assert.equal(plain.wasPrevented, false);
  assert.ok(zoomedInWithCtrl.scale > startScale && zoomedInWithCtrl.wasPrevented);
  assert.ok(zoomedInWithCommand.scale > zoomedInWithCtrl.scale && zoomedInWithCommand.wasPrevented);
  assert.ok(zoomedOut.scale < zoomedInWithCommand.scale && zoomedOut.wasPrevented);
  assert.equal(afterWheel.zoomLabel, `${Math.round(afterWheel.scale * 100)}%`);
});

test("the toolbar groups are spaced well apart", async () => {
  const page = await openViewer(plainPdf);

  const gaps = (await page.evaluate(() => {
    const groups = [...document.querySelectorAll("#toolbar .toolbarGroup")] as HTMLElement[];
    return groups.slice(1).map((group, index) => group.getBoundingClientRect().left - groups[index].getBoundingClientRect().right);
  })) as number[];
  await page.close();

  console.log("gaps between toolbar groups (px):", JSON.stringify(gaps.map((gap) => Math.round(gap))));
  assert.equal(gaps.length, 3);
  assert.ok(gaps.every((gap) => gap >= 20), JSON.stringify(gaps));
});
