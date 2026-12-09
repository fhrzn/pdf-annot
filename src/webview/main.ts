import * as pdfjsLib from "pdfjs-dist";
import { EventBus, PDFLinkService, PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { targetOf } from "../shared/annotationInfo.js";
import type { AnnotationInfo } from "../shared/annotationInfo.js";
import { base64ToBytes } from "../shared/base64ToBytes.js";
import { highlightColorNames } from "../shared/colors.js";
import { findHighlightAt } from "../shared/hitTest.js";
import { parsePageNumber, wheelScaleFactor } from "../shared/zoom.js";
import type { HostToWebviewMessage, SelectionPart, WebviewToHostMessage } from "../shared/messages.js";
import { createHighlightPopup } from "./highlightPopup.js";
import { createPageMenu } from "./pageMenu.js";
import { readPagePointUnderMouse } from "./pageGeometry.js";
import { readSelection } from "./selection.js";
import { createSelectionToolbar } from "./selectionToolbar.js";
import { coverVisiblePages, waitForVisiblePagesToDraw } from "./reloadOverlay.js";
import { renderSidebar } from "./sidebar.js";
import { buildUi } from "./ui.js";
import { showZoomInSelect } from "./zoomSelect.js";

declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
};

type ViewerState = {
  pageCount: number;
  annotationCount: number;
  page: number;
  scrollTop: number;
  scaleValue: string;
};

type SavedSettings = {
  colorName: string;
  autoHighlight: boolean;
  sidebarOpen: boolean;
};

const smallestHighlightableTextLength = 2;

const vscodeApi = typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : undefined;

// Outside VS Code (the dev page) there is no host, so the messages are kept here for the browser tests to read
const devOutbox: WebviewToHostMessage[] = [];
(window as unknown as { pdfannotOutbox: WebviewToHostMessage[] }).pdfannotOutbox = devOutbox;

function sendToHost(message: WebviewToHostMessage): void {
  if (vscodeApi !== undefined) {
    vscodeApi.postMessage(message);
  } else {
    devOutbox.push(message);
  }
}

const ui = buildUi(document.getElementById("root") as HTMLElement);

const eventBus = new EventBus();
const linkService = new PDFLinkService({ eventBus });
const pdfViewer = new PDFViewer({ container: ui.container, eventBus, linkService });
linkService.setViewer(pdfViewer);

// Exposed so the browser tests can read the zoom and the current page
(window as unknown as { pdfViewer: PDFViewer }).pdfViewer = pdfViewer;

let isFirstLoad = true;
let currentItems: AnnotationInfo[] = [];

const savedSettings = (vscodeApi?.getState() ?? {}) as Partial<SavedSettings>;
let currentColor = highlightColorNames.includes(savedSettings.colorName ?? "") ? (savedSettings.colorName as string) : "yellow";
let autoHighlightOn = savedSettings.autoHighlight === true;
let sidebarOpen = savedSettings.sidebarOpen === true;

function saveSettings(): void {
  vscodeApi?.setState({ colorName: currentColor, autoHighlight: autoHighlightOn, sidebarOpen } satisfies SavedSettings);
}

let statusTimer: ReturnType<typeof setTimeout> | undefined;
function showStatus(message: string): void {
  ui.statusMessage.textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => (ui.statusMessage.textContent = ""), 5000);
}

const selectionToolbar = createSelectionToolbar({
  getColor: () => currentColor,
  setColor: (colorName) => chooseColor(colorName),
  onHighlight: (parts, colorName, note) => sendHighlight(parts, colorName, note),
});

const highlightPopup = createHighlightPopup({
  onSaveNote: (item, note) => sendToHost({ type: "updateNote", target: targetOf(item), note }),
  onChangeColor: (item, colorName) => sendToHost({ type: "updateColor", target: targetOf(item), color: colorName }),
  onDelete: (item) => deleteAnnotation(item),
});

function deleteAnnotation(item: AnnotationInfo): void {
  sendToHost({ type: "deleteHighlight", target: targetOf(item) });
}

function chooseColor(colorName: string): void {
  currentColor = colorName;
  for (const [name, button] of ui.colorButtons) {
    button.classList.toggle("active", name === currentColor);
  }
  selectionToolbar.refreshColor();
  saveSettings();
}

function sendHighlight(parts: SelectionPart[], colorName: string, note: string): void {
  sendToHost({ type: "addHighlight", parts, color: colorName, note });
}

function setSidebarOpen(open: boolean): void {
  sidebarOpen = open;
  document.body.classList.toggle("sidebarOpen", open);
  saveSettings();
}

function jumpToAnnotation(item: AnnotationInfo): void {
  const pageView = pdfViewer.getPageView(item.pageNumber - 1);
  const pageBox = pageView.div.getBoundingClientRect();
  const containerBox = ui.container.getBoundingClientRect();
  const pageTopInContainer = pageBox.top - containerBox.top + ui.container.scrollTop;
  const marginAboveAnnotation = 80;
  ui.container.scrollTop = Math.max(0, pageTopInContainer + item.bounds[1] * pageView.viewport.scale - marginAboveAnnotation);
}

const sidebarHandlers = { onJump: jumpToAnnotation, onDelete: deleteAnnotation };

async function startWorker(): Promise<void> {
  // The worker file is fetched and wrapped in a blob URL because a webview cannot start a worker from another origin
  const workerUrl = document.body.dataset.workerUrl as string;
  const workerCode = await (await fetch(workerUrl)).text();
  const workerBlob = new Blob([workerCode], { type: "text/javascript" });
  pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(workerBlob);
}

async function countHighlights(pdfDocument: pdfjsLib.PDFDocumentProxy): Promise<number> {
  let highlightCount = 0;
  for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber++) {
    const page = await pdfDocument.getPage(pageNumber);
    const annotations = await page.getAnnotations();
    highlightCount += annotations.filter((annotation) => annotation.subtype === "Highlight").length;
  }
  return highlightCount;
}

function waitForPagesInit(): Promise<void> {
  return new Promise((resolve) => eventBus.on("pagesinit", () => resolve(), { once: true }));
}

// Counts the documents opened and freed, so the browser tests can check that nothing stays in memory
const documentCounts = { opened: 0, destroyed: 0 };
(window as unknown as { pdfannotDocuments: typeof documentCounts }).pdfannotDocuments = documentCounts;

// A file that arrives while another one is still being shown waits for its turn, so two overlays never exist at once
let loadChain: Promise<void> = Promise.resolve();

let shownLoadingTask: pdfjsLib.PDFDocumentLoadingTask | undefined;

function freeDocument(loadingTask: pdfjsLib.PDFDocumentLoadingTask): void {
  loadingTask.destroy().then(() => documentCounts.destroyed++);
}

async function loadPdf(bytes: Uint8Array): Promise<void> {
  const savedScrollTop = ui.container.scrollTop;
  const savedScaleValue = String(pdfViewer.currentScaleValue || "page-width");
  // The old pages are copied before pdf.js throws them away, and stay on screen until the new pages are drawn
  const overlay = isFirstLoad ? undefined : coverVisiblePages(ui.container);

  const dataUrl = document.body.dataset.pdfjsDataUrl as string;
  const loadingTask = pdfjsLib.getDocument({
    data: bytes,
    cMapUrl: `${dataUrl}/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${dataUrl}/standard_fonts/`,
    wasmUrl: `${dataUrl}/wasm/`,
  });
  documentCounts.opened++;

  try {
    const pdfDocument = await loadingTask.promise;

    const pagesReady = waitForPagesInit();
    pdfViewer.setDocument(pdfDocument);
    linkService.setDocument(pdfDocument, null);
    await pagesReady;

    // Keep the zoom and the scroll position the reader had before the reload
    pdfViewer.currentScaleValue = isFirstLoad ? "page-width" : savedScaleValue;
    if (!isFirstLoad) {
      ui.container.scrollTop = savedScrollTop;
    }
    isFirstLoad = false;
    const pagesDrawn = overlay === undefined ? Promise.resolve() : waitForVisiblePagesToDraw(ui.container, eventBus);

    const state: ViewerState = {
      pageCount: pdfDocument.numPages,
      annotationCount: await countHighlights(pdfDocument),
      page: pdfViewer.currentPageNumber,
      scrollTop: ui.container.scrollTop,
      scaleValue: String(pdfViewer.currentScaleValue),
    };
    (window as unknown as { pdfannotState: ViewerState }).pdfannotState = state;
    sendToHost({ type: "loaded", ...state });

    await pagesDrawn;
    const previousLoadingTask = shownLoadingTask;
    shownLoadingTask = loadingTask;
    if (previousLoadingTask !== undefined) {
      freeDocument(previousLoadingTask);
    }
  } catch (error) {
    freeDocument(loadingTask);
    throw error;
  } finally {
    overlay?.remove();
  }
}

function showError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  showStatus(message);
  sendToHost({ type: "error", message });
}

function showPopupForClickedHighlight(event: MouseEvent): void {
  const point = readPagePointUnderMouse(pdfViewer, event);
  if (point === undefined) {
    return;
  }
  const clickedHighlight = findHighlightAt(currentItems, point.pageNumber, point.x, point.y);
  if (clickedHighlight !== undefined) {
    highlightPopup.show(clickedHighlight, { left: event.clientX, top: event.clientY + 12 });
  }
}

function handleMouseUp(event: MouseEvent): void {
  const selection = readSelection(pdfViewer);
  const selectedLength = selection === undefined ? 0 : selection.parts.reduce((total, part) => total + part.text.length, 0);
  if (selection === undefined || selectedLength < smallestHighlightableTextLength) {
    selectionToolbar.hide();
    if (selection === undefined) {
      showPopupForClickedHighlight(event);
    }
    return;
  }
  highlightPopup.hide();

  if (autoHighlightOn) {
    sendHighlight(selection.parts, currentColor, "");
    window.getSelection()?.removeAllRanges();
  } else {
    selectionToolbar.show(selection);
  }
}

function showCurrentPage(): void {
  ui.pageInput.value = String(pdfViewer.currentPageNumber);
  ui.pageInput.placeholder = String(pdfViewer.currentPageNumber);
  ui.pagePrevious.disabled = pdfViewer.currentPageNumber <= 1;
  ui.pageNext.disabled = pdfViewer.currentPageNumber >= pdfViewer.pagesCount;
}

function showPageCount(): void {
  ui.pageCount.textContent = `/ ${pdfViewer.pagesCount}`;
}

function goToPage(pageNumber: number): void {
  pdfViewer.currentPageNumber = pageNumber;
  showCurrentPage();
}

function goToTypedPage(): void {
  const pageNumber = parsePageNumber(ui.pageInput.value, pdfViewer.pagesCount);
  if (pageNumber !== undefined) {
    goToPage(pageNumber);
  }
  showCurrentPage();
}

eventBus.on("pagechanging", () => {
  if (document.activeElement !== ui.pageInput) {
    showCurrentPage();
  }
});
eventBus.on("pagesinit", () => {
  showPageCount();
  showCurrentPage();
});
eventBus.on("scalechanging", (event: { scale: number; presetValue?: string }) => {
  showZoomInSelect(ui.zoomSelect, event.scale, event.presetValue);
});

ui.zoomOut.addEventListener("click", () => pdfViewer.decreaseScale());
ui.zoomIn.addEventListener("click", () => pdfViewer.increaseScale());
ui.zoomSelect.addEventListener("change", () => {
  if (ui.zoomSelect.value !== "custom") {
    pdfViewer.currentScaleValue = ui.zoomSelect.value;
  }
});

ui.pagePrevious.addEventListener("click", () => goToPage(pdfViewer.currentPageNumber - 1));
ui.pageNext.addEventListener("click", () => goToPage(pdfViewer.currentPageNumber + 1));
createPageMenu({
  input: ui.pageInput,
  getPageCount: () => pdfViewer.pagesCount,
  getCurrentPage: () => pdfViewer.currentPageNumber,
  onChoose: goToPage,
});
ui.pageInput.addEventListener("focus", () => (ui.pageInput.value = ""));
ui.pageInput.addEventListener("blur", showCurrentPage);
ui.pageInput.addEventListener("change", goToTypedPage);
ui.pageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    goToTypedPage();
    ui.pageInput.blur();
  }
});

// Command (Mac) or Control with the scroll wheel zooms. A pinch on a trackpad is sent as the same event
ui.container.addEventListener(
  "wheel",
  (event) => {
    if (!event.ctrlKey && !event.metaKey) {
      return;
    }
    event.preventDefault();
    pdfViewer.updateScale({ scaleFactor: wheelScaleFactor(event.deltaY), origin: [event.clientX, event.clientY] });
  },
  { passive: false },
);

for (const [colorName, button] of ui.colorButtons) {
  button.addEventListener("click", () => chooseColor(colorName));
}
ui.autoHighlight.addEventListener("change", () => {
  autoHighlightOn = ui.autoHighlight.checked;
  saveSettings();
});
ui.undo.addEventListener("click", () => sendToHost({ type: "undo" }));
ui.redo.addEventListener("click", () => sendToHost({ type: "redo" }));
ui.sidebarToggle.addEventListener("click", () => setSidebarOpen(!sidebarOpen));

// The page shows a hand over any highlight, not only over the ones that have a note
ui.container.addEventListener("mousemove", (event) => {
  const point = readPagePointUnderMouse(pdfViewer, event);
  const isOverHighlight = point !== undefined && findHighlightAt(currentItems, point.pageNumber, point.x, point.y) !== undefined;
  ui.container.classList.toggle("overHighlight", isOverHighlight);
});

// The selection is final only after the mouse button is released
ui.container.addEventListener("mouseup", (event) => setTimeout(() => handleMouseUp(event), 0));

// The arrow keys turn the page, unless the page is zoomed wider than the window, where they are needed to scroll sideways
document.addEventListener("keydown", (event) => {
  const isArrowKey = event.key === "ArrowLeft" || event.key === "ArrowRight";
  const isTyping = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement;
  const hasSidewaysScroll = ui.container.scrollWidth > ui.container.clientWidth + 1;
  if (!isArrowKey || isTyping || hasSidewaysScroll || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
    return;
  }
  event.preventDefault();
  goToPage(pdfViewer.currentPageNumber + (event.key === "ArrowRight" ? 1 : -1));
});

document.addEventListener("keydown", (event) => {
  const isUndoRedoKey = (event.metaKey || event.ctrlKey) && (event.key.toLowerCase() === "z" || event.key.toLowerCase() === "y");
  if (!isUndoRedoKey || event.target instanceof HTMLTextAreaElement) {
    return;
  }
  event.preventDefault();
  const isRedo = event.key.toLowerCase() === "y" || event.shiftKey;
  sendToHost({ type: isRedo ? "redo" : "undo" });
});

window.addEventListener("message", (event) => {
  const message = event.data as HostToWebviewMessage;
  if (message.type === "load") {
    // The file arrives as base64 text, because VS Code does not reliably pass byte arrays between the host and the webview
    const bytes = base64ToBytes(message.base64);
    loadChain = loadChain.then(() => loadPdf(bytes)).catch(showError);
  } else if (message.type === "annotations") {
    currentItems = message.items;
    highlightPopup.hide();
    renderSidebar(ui.sidebarList, currentItems, sidebarHandlers);
  } else if (message.type === "historyState") {
    ui.undo.disabled = !message.canUndo;
    ui.redo.disabled = !message.canRedo;
  } else if (message.type === "status") {
    showStatus(message.message);
  }
});

async function start(): Promise<void> {
  chooseColor(currentColor);
  ui.autoHighlight.checked = autoHighlightOn;
  setSidebarOpen(sidebarOpen);
  renderSidebar(ui.sidebarList, [], sidebarHandlers);

  await startWorker();
  // Outside VS Code (the dev page), the PDF to open is given in the address as ?pdf=
  const pdfUrl = new URLSearchParams(window.location.search).get("pdf");
  if (pdfUrl !== null) {
    const response = await fetch(pdfUrl);
    const bytes = new Uint8Array(await response.arrayBuffer());
    loadChain = loadChain.then(() => loadPdf(bytes));
    await loadChain;
  }
  sendToHost({ type: "ready" });
}

start().catch(showError);
