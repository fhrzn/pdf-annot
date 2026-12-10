import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { PDFPage } from "mupdf";
import * as vscode from "vscode";
import type { AnnotationsSentEvent, LoadTimingsEvent, ViewerLoadedEvent } from "../../extension/pdfViewerProvider.js";
import type { WebviewToHostMessage } from "../../shared/messages.js";

const runCommand = promisify(execFile);

const ourViewType = "pdfannot.viewer";
const latexWorkshopViewType = "latex-workshop-pdf-hook";
const configuredAuthor = "Test Reader";

type ExtensionApi = {
  onViewerLoaded: vscode.Event<ViewerLoadedEvent>;
  onLoadTimings: vscode.Event<LoadTimingsEvent>;
  onAnnotationsSent: vscode.Event<AnnotationsSentEvent>;
  simulateWebviewMessage: (uri: vscode.Uri, message: WebviewToHostMessage) => void;
};

const projectRoot = process.env.PDFANNOT_PROJECT_ROOT as string;
const workspace = process.env.PDFANNOT_WORKSPACE as string;
const nodePath = process.env.PDFANNOT_NODE as string;
const livePdfPath = path.join(workspace, "live.pdf");
const livePdfUri = vscode.Uri.file(livePdfPath);
const cliPath = path.join(projectRoot, "dist/cli/index.js");
const defaultLargePdf = path.join(projectRoot, "src/tests/fixtures/The KnowWhereGraph  A Large‐Scale Geo‐Knowledge Graph for Interdisciplinary Knowledge.pdf");
// A bigger copy of the same paper can be given to see how the viewer handles a much larger file (see scripts/makeLargePdf.mjs)
const largePdfSource = process.env.PDFANNOT_LARGE_PDF || defaultLargePdf;

const loadedEvents: ViewerLoadedEvent[] = [];
const annotationEvents: AnnotationsSentEvent[] = [];
const timingsEvents: LoadTimingsEvent[] = [];
let extensionApi: ExtensionApi;

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitFor(description: string, condition: () => boolean, timeoutMs: number, extraInfo: () => string = () => ""): Promise<void> {
  const startedAt = Date.now();
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error(`timed out after ${timeoutMs} ms waiting for: ${description}\nopen tabs: ${describeTabs()}\n${extraInfo()}`);
    }
    await sleep(50);
  }
}

function listTabViewTypes(): string[] {
  const viewTypes: string[] = [];
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      const input = tab.input;
      if (input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputWebview) {
        viewTypes.push(input.viewType);
      } else {
        viewTypes.push("other");
      }
    }
  }
  return viewTypes;
}

function describeTabs(): string {
  return JSON.stringify(listTabViewTypes());
}

function hasOurViewerTab(): boolean {
  return listTabViewTypes().includes(ourViewType);
}

function hasLatexWorkshopTab(): boolean {
  return listTabViewTypes().some((viewType) => viewType.includes("latex-workshop"));
}

async function activateOurExtension(): Promise<void> {
  const extension = vscode.extensions.all.find((candidate) => candidate.packageJSON.name === "pdfannot");
  if (extension === undefined) {
    throw new Error("the pdfannot extension was not loaded");
  }
  extensionApi = await extension.activate();
  extensionApi.onViewerLoaded((event) => loadedEvents.push(event));
  extensionApi.onAnnotationsSent((event) => annotationEvents.push(event));
  extensionApi.onLoadTimings((event) => timingsEvents.push(event));
  console.log("PASS extension pdfannot activated");
}

function latestHighlightCount(): number {
  return loadedEvents[loadedEvents.length - 1].annotationCount;
}

async function waitForViewerToShow(expectedCount: number, loadedEventsBefore: number, description: string): Promise<void> {
  await waitFor(
    description,
    () => loadedEvents.slice(loadedEventsBefore).some((event) => event.annotationCount === expectedCount),
    10000,
    () => `viewer events since: ${JSON.stringify(loadedEvents.slice(loadedEventsBefore))}`,
  );
}

function latestAnnotationList() {
  return annotationEvents[annotationEvents.length - 1].items;
}

async function runHighlightsFromTheViewer(): Promise<void> {
  const mupdf = await import("mupdf");
  const bytesBefore = fs.readFileSync(livePdfPath);
  const page = mupdf.Document.openDocument(bytesBefore, "application/pdf").asPDF()!.loadPage(0) as PDFPage;
  const quads = page.search("Interplay of Color", "ignore-case")[0];
  const countBefore = latestHighlightCount();

  // The webview sends this message when you select text and press Highlight + note
  const loadedBefore = loadedEvents.length;
  const startedAt = Date.now();
  extensionApi.simulateWebviewMessage(livePdfUri, {
    type: "addHighlight",
    parts: [{ pageNumber: 1, text: "Interplay of Color", quads }],
    color: "green",
    note: "from the viewer",
  });
  await waitForViewerToShow(countBefore + 1, loadedBefore, "the viewer to show the highlight made in the viewer");
  const elapsedMs = Date.now() - startedAt;

  const added = latestAnnotationList().find((item) => item.note === "from the viewer");
  if (added === undefined) {
    throw new Error("the new highlight is not in the annotation list sent to the viewer");
  }
  if (added.author !== configuredAuthor || added.text !== "Interplay of Color" || added.id === "" || added.color === "") {
    throw new Error(`unexpected highlight: ${JSON.stringify(added)}`);
  }
  const bytesAfterAdd = fs.readFileSync(livePdfPath);
  if (Buffer.compare(bytesAfterAdd.subarray(0, bytesBefore.length), bytesBefore) !== 0 || bytesAfterAdd.length <= bytesBefore.length) {
    throw new Error("the file was not saved incrementally");
  }
  console.log(`PASS a highlight made in the viewer was written into the open file and shown after ${elapsedMs} ms (author "${added.author}", color ${added.color}, text "${added.text}")`);
  if (elapsedMs > 2000) {
    throw new Error(`the viewer needed ${elapsedMs} ms, the limit is 2000 ms`);
  }

  // Our own write must cause one reload, not a second one when the file watcher notices the change
  await sleep(1200);
  const reloadsAfterAdd = loadedEvents.length - loadedBefore;
  console.log(`PASS the viewer reloaded ${reloadsAfterAdd} time(s) for that one highlight`);
  if (reloadsAfterAdd !== 1) {
    throw new Error(`expected exactly 1 reload, got ${reloadsAfterAdd}`);
  }

  // Undo and redo
  const loadedBeforeUndo = loadedEvents.length;
  extensionApi.simulateWebviewMessage(livePdfUri, { type: "undo" });
  await waitForViewerToShow(countBefore, loadedBeforeUndo, "the viewer to show the highlight gone after undo");
  if (latestAnnotationList().some((item) => item.id === added.id)) {
    throw new Error("the highlight is still listed after undo");
  }
  const bytesAfterUndo = fs.readFileSync(livePdfPath);
  if (Buffer.compare(bytesAfterUndo.subarray(0, bytesAfterAdd.length), bytesAfterAdd) !== 0) {
    throw new Error("undo changed bytes that were already in the file");
  }
  console.log("PASS undo removed the highlight, and the earlier bytes of the file did not change");

  const loadedBeforeRedo = loadedEvents.length;
  extensionApi.simulateWebviewMessage(livePdfUri, { type: "redo" });
  await waitForViewerToShow(countBefore + 1, loadedBeforeRedo, "the viewer to show the highlight again after redo");
  const restored = latestAnnotationList().find((item) => item.id === added.id);
  if (restored === undefined || restored.note !== "from the viewer" || restored.color !== added.color) {
    throw new Error(`redo did not bring the same highlight back: ${JSON.stringify(restored)}`);
  }
  console.log("PASS redo brought the same highlight back (same id, note and color)");

  // Claude adds highlights from the terminal straight into the file that is open in the viewer
  const loadedBeforeCli = loadedEvents.length;
  await runCommand(nodePath, [cliPath, "add", livePdfPath, "--in-place", "--quote", "Tourist", "--page", "1", "--all", "--color", "pink"]);
  const cliFinishedAt = Date.now();
  await waitForViewerToShow(countBefore + 1 + 3, loadedBeforeCli, "the viewer to show the highlights added with --in-place");
  const inPlaceElapsedMs = Date.now() - cliFinishedAt;
  const pinkCount = latestAnnotationList().filter((item) => item.color === "#ff99cc").length;
  console.log(`PASS add --in-place wrote into the open file and the viewer showed it after ${inPlaceElapsedMs} ms (${pinkCount} pink highlights)`);
  if (inPlaceElapsedMs > 2000 || pinkCount !== 3) {
    throw new Error(`in-place add: ${inPlaceElapsedMs} ms, ${pinkCount} pink highlights`);
  }

  await runEditsFromTheViewer(added, countBefore + 1 + 3);
}

function readAnnotationIndexFile(): { annotations: { id: string; note: string; created: string; modified: string }[] } {
  return JSON.parse(fs.readFileSync(`${livePdfPath}.annotations.json`, "utf8"));
}

async function runEditsFromTheViewer(added: { id: string; created: string; modified: string }, countBefore: number): Promise<void> {
  if (added.created === "" || added.modified === "") {
    throw new Error(`the highlight made in the viewer has no dates: ${JSON.stringify(added)}`);
  }
  console.log(`PASS a highlight made in the viewer has a creation date (${added.created}) and a modification date (${added.modified})`);

  // Changing the note from the popup keeps the creation date and does not add or remove a highlight
  await sleep(1100);
  extensionApi.simulateWebviewMessage(livePdfUri, { type: "updateNote", target: { id: added.id, pageNumber: 1 }, note: "edited in the viewer" });
  await waitFor("the viewer list to show the edited note", () => latestAnnotationList().some((item) => item.id === added.id && item.note === "edited in the viewer"), 10000);
  const edited = latestAnnotationList().find((item) => item.id === added.id)!;
  if (edited.created !== added.created || edited.modified <= added.modified || latestAnnotationList().length !== countBefore) {
    throw new Error(`edited highlight: ${JSON.stringify(edited)}`);
  }
  console.log(`PASS editing the note kept the creation date and moved the modification date to ${edited.modified}`);

  const indexAfterEdit = readAnnotationIndexFile();
  const indexEntry = indexAfterEdit.annotations.find((annotation) => annotation.id === added.id);
  if (indexEntry === undefined || indexEntry.note !== "edited in the viewer" || indexAfterEdit.annotations.length !== countBefore || indexAfterEdit.annotations[0].id !== added.id) {
    throw new Error(`the annotation index file is not up to date: ${JSON.stringify(indexAfterEdit.annotations[0])}`);
  }
  console.log(`PASS the file live.pdf.annotations.json lists ${indexAfterEdit.annotations.length} annotations, the edited one first`);

  // Changing the color from the popup keeps the note and the creation date
  await sleep(1100);
  extensionApi.simulateWebviewMessage(livePdfUri, { type: "updateColor", target: { id: added.id, pageNumber: 1 }, color: "orange" });
  await waitFor("the viewer list to show the new color", () => latestAnnotationList().some((item) => item.id === added.id && item.color === "#ffb259"), 10000);
  const recolored = latestAnnotationList().find((item) => item.id === added.id)!;
  if (recolored.note !== "edited in the viewer" || recolored.created !== added.created || recolored.modified <= edited.modified) {
    throw new Error(`recolored highlight: ${JSON.stringify(recolored)}`);
  }
  console.log(`PASS changing the color to orange (${recolored.color}) kept the note and the creation date and moved the modification date to ${recolored.modified}`);

  // Deleting a highlight, and undoing the delete
  const toDelete = latestAnnotationList().find((item) => item.color === "#ff99cc")!;
  const loadedBeforeDelete = loadedEvents.length;
  extensionApi.simulateWebviewMessage(livePdfUri, { type: "deleteHighlight", target: { id: toDelete.id, pageNumber: toDelete.pageNumber, bounds: toDelete.bounds } });
  await waitForViewerToShow(countBefore - 1, loadedBeforeDelete, "the viewer to show one highlight fewer after the delete");
  if (latestAnnotationList().some((item) => item.id === toDelete.id) || readAnnotationIndexFile().annotations.some((annotation) => annotation.id === toDelete.id)) {
    throw new Error("the deleted highlight is still listed");
  }
  console.log("PASS delete removed the highlight from the file, the viewer list and the index file");

  const loadedBeforeUndoDelete = loadedEvents.length;
  extensionApi.simulateWebviewMessage(livePdfUri, { type: "undo" });
  await waitForViewerToShow(countBefore, loadedBeforeUndoDelete, "the viewer to show the deleted highlight again after undo");
  const back = latestAnnotationList().find((item) => item.id === toDelete.id);
  if (back === undefined || back.created !== toDelete.created) {
    throw new Error(`undo of the delete did not bring the same highlight back: ${JSON.stringify(back)}`);
  }
  console.log("PASS undo brought the deleted highlight back with the same id and creation date");
}

function describeProcess(command: string): string {
  if (command.includes("Helper (Renderer)")) {
    return "renderers (windows and webviews)";
  }
  if (command.includes("Helper (Plugin)")) {
    return "extension host";
  }
  return "other";
}

// The memory of the whole test VS Code, found by walking up from this process to the VS Code main process, in megabytes for each kind of process
function readVsCodeMemoryMegabytes(): Record<string, number> {
  const rows = execFileSync("ps", ["-A", "-o", "pid=,ppid=,rss=,command="])
    .toString()
    .trim()
    .split("\n")
    .map((line) => {
      const [pid, parentPid, rss] = line.trim().split(/\s+/, 3).map(Number);
      return { pid, parentPid, rss, command: line };
    });

  let mainProcess = rows.find((row) => row.pid === process.pid);
  while (mainProcess !== undefined && !(mainProcess.command.includes("/Contents/MacOS/Code") && !mainProcess.command.includes("Helper"))) {
    mainProcess = rows.find((row) => row.pid === mainProcess!.parentPid);
  }
  if (mainProcess === undefined) {
    throw new Error("could not find the VS Code main process above the extension host");
  }

  const treePids = new Set([mainProcess.pid]);
  let foundNewProcess = true;
  while (foundNewProcess) {
    foundNewProcess = false;
    for (const row of rows) {
      if (treePids.has(row.parentPid) && !treePids.has(row.pid)) {
        treePids.add(row.pid);
        foundNewProcess = true;
      }
    }
  }

  const kilobytesByKind: Record<string, number> = { total: 0 };
  for (const row of rows.filter((candidate) => treePids.has(candidate.pid))) {
    const kind = describeProcess(row.command);
    kilobytesByKind[kind] = (kilobytesByKind[kind] ?? 0) + row.rss;
    kilobytesByKind.total += row.rss;
  }
  return Object.fromEntries(Object.entries(kilobytesByKind).map(([kind, kilobytes]) => [kind, Math.round(kilobytes / 1024)]));
}

function describeMemoryChange(before: Record<string, number>, after: Record<string, number>): string {
  return Object.keys(after)
    .map((kind) => `${kind} ${before[kind] ?? 0} -> ${after[kind]} MB (${after[kind] - (before[kind] ?? 0)})`)
    .join(" | ");
}

async function waitForTimingsOf(uri: vscode.Uri, timingsBefore: number): Promise<LoadTimingsEvent> {
  await waitFor(
    "the viewer to report the load timings",
    () => timingsEvents.slice(timingsBefore).some((event) => event.uri === uri.toString()),
    30000,
    () => `timings seen: ${JSON.stringify(timingsEvents.map((event) => event.uri))}, loaded events: ${JSON.stringify(loadedEvents.slice(-3))}`,
  );
  return timingsEvents.slice(timingsBefore).find((event) => event.uri === uri.toString())!;
}

async function runLargePdfLoad(): Promise<void> {
  const largePdfPath = path.join(workspace, "large.pdf");
  fs.copyFileSync(largePdfSource, largePdfPath);
  const largePdfUri = vscode.Uri.file(largePdfPath);
  const sizeMegabytes = (fs.statSync(largePdfPath).size / 1024 / 1024).toFixed(1);

  await sleep(2000);
  const memoryBefore = readVsCodeMemoryMegabytes();
  const timingsBeforeOpen = timingsEvents.length;
  const loadedBeforeOpen = loadedEvents.length;
  const openStartedAt = Date.now();
  await vscode.commands.executeCommand("vscode.open", largePdfUri);
  const opened = await waitForTimingsOf(largePdfUri, timingsBeforeOpen);
  const openElapsedMs = Date.now() - openStartedAt;
  const loadedEvent = loadedEvents.slice(loadedBeforeOpen).find((event) => event.uri === largePdfUri.toString());
  if (loadedEvent === undefined || loadedEvent.pageCount !== 20) {
    throw new Error(`expected the large PDF to load with 20 pages, got ${JSON.stringify(loadedEvent)}`);
  }
  console.log(`PASS large PDF (${sizeMegabytes} MB, ${loadedEvent.pageCount} pages) opened: ${openElapsedMs} ms from vscode.open to the first page, timings ${JSON.stringify(opened.timings)}`);

  // A highlight from the viewer makes the file change, and the viewer opens the new file
  const mupdf = await import("mupdf");
  const page = mupdf.Document.openDocument(fs.readFileSync(largePdfPath), "application/pdf").asPDF()!.loadPage(0) as PDFPage;
  const quads = page.search("KnowWhereGraph", "ignore-case")[0];
  const highlightsBeforeEdit = loadedEvent.annotationCount;
  const timingsBeforeReload = timingsEvents.length;
  const loadedBeforeReload = loadedEvents.length;
  const reloadStartedAt = Date.now();
  extensionApi.simulateWebviewMessage(largePdfUri, {
    type: "addHighlight",
    parts: [{ pageNumber: 1, text: "KnowWhereGraph", quads }],
    color: "yellow",
    note: "",
  });
  const reloaded = await waitForTimingsOf(largePdfUri, timingsBeforeReload);
  const reloadElapsedMs = Date.now() - reloadStartedAt;
  const reloadedEvent = loadedEvents.slice(loadedBeforeReload).find((event) => event.uri === largePdfUri.toString());
  if (reloadedEvent === undefined || reloadedEvent.annotationCount !== highlightsBeforeEdit + 1) {
    throw new Error(`expected ${highlightsBeforeEdit + 1} highlights after the edit, got ${JSON.stringify(reloadedEvent)}`);
  }
  console.log(`PASS large PDF after adding a highlight: ${reloadElapsedMs} ms from the edit to the first page, timings ${JSON.stringify(reloaded.timings)}`);

  await sleep(3000);
  const memoryAfter = readVsCodeMemoryMegabytes();
  console.log(`PASS memory of VS Code before and after opening the large PDF and one edit: ${describeMemoryChange(memoryBefore, memoryAfter)}`);
}

async function runWithConfig(): Promise<void> {
  await waitFor(
    "the workspace setting editorAssociations to be loaded",
    () => "*.pdf" in (vscode.workspace.getConfiguration("workbench").get<object>("editorAssociations") ?? {}),
    10000,
  );

  await vscode.commands.executeCommand("vscode.open", livePdfUri);
  await waitFor("the pdfannot viewer tab", hasOurViewerTab, 15000);
  await waitFor("the viewer to finish loading the PDF", () => loadedEvents.length > 0, 20000);
  const firstLoad = loadedEvents[loadedEvents.length - 1];
  console.log(`PASS a plain vscode.open of a .pdf opens the pdfannot viewer (tabs: ${describeTabs()})`);
  console.log(`PASS viewer loaded the PDF: ${firstLoad.pageCount} pages, ${firstLoad.annotationCount} highlights`);
  if (firstLoad.pageCount !== 19 || firstLoad.annotationCount !== 0) {
    throw new Error(`expected 19 pages and 0 highlights, got ${JSON.stringify(firstLoad)}`);
  }

  // Claude adds highlights from the terminal: the CLI overwrites the file the viewer has open
  const sourcePdf = path.join(projectRoot, "src/tests/fixtures/126014744-fixture.pdf");
  await runCommand(nodePath, [cliPath, "add", sourcePdf, "--output", livePdfPath, "--quote", "color", "--page", "1", "--all", "--note", "from claude"]);
  const cliFinishedAt = Date.now();
  const eventsBefore = loadedEvents.length;

  await waitForViewerToShow(16, eventsBefore, "the viewer to show the 16 new highlights");
  const elapsedMs = Date.now() - cliFinishedAt;
  console.log(`PASS a highlight added through the CLI appeared in the open viewer after ${elapsedMs} ms`);
  if (elapsedMs > 2000) {
    throw new Error(`the viewer needed ${elapsedMs} ms, the limit is 2000 ms`);
  }

  // mupdf in the extension host: this test code runs in the same process as the extension
  const mupdf = await import("mupdf");
  const pdf = mupdf.Document.openDocument(fs.readFileSync(livePdfPath), "application/pdf").asPDF();
  const highlightCount = (pdf!.loadPage(0) as PDFPage).getAnnotations().length;
  console.log(`PASS mupdf loads in the extension host: ${pdf!.countPages()} pages, ${highlightCount} annotations on page 1`);
  if (pdf!.countPages() !== 19 || highlightCount !== 16) {
    throw new Error("mupdf read unexpected content");
  }

  await runHighlightsFromTheViewer();
  await runLargePdfLoad();

  // Coexistence: LaTeX Workshop is still installed and can still open the same file
  if (vscode.extensions.getExtension("james-yu.latex-workshop") === undefined) {
    const idsSeen = vscode.extensions.all.map((extension) => extension.id).filter((id) => !id.startsWith("vscode."));
    throw new Error(`LaTeX Workshop is not installed in this VS Code, the coexistence check needs it. Extensions seen: ${JSON.stringify(idsSeen)}`);
  }
  await vscode.commands.executeCommand("vscode.openWith", livePdfUri, latexWorkshopViewType);
  await waitFor("a LaTeX Workshop viewer tab", hasLatexWorkshopTab, 20000);
  const commands = await vscode.commands.getCommands(true);
  console.log(`PASS LaTeX Workshop still opens the same PDF (tabs: ${describeTabs()})`);
  if (!commands.includes("latex-workshop.view")) {
    throw new Error("the LaTeX Workshop command latex-workshop.view is gone");
  }
  console.log("PASS the LaTeX Workshop command latex-workshop.view is still registered");
}

async function runWithoutConfig(): Promise<void> {
  await vscode.commands.executeCommand("vscode.open", livePdfUri);
  await waitFor("a LaTeX Workshop viewer tab", hasLatexWorkshopTab, 20000);
  await sleep(1500);

  console.log(`PASS without the project setting, a plain vscode.open uses LaTeX Workshop (tabs: ${describeTabs()})`);
  if (hasOurViewerTab() || loadedEvents.length > 0) {
    throw new Error("the pdfannot viewer opened without being asked to");
  }
  console.log("PASS the pdfannot viewer did not take over the PDF");
}

export async function run(): Promise<void> {
  const scenario = process.env.PDFANNOT_SCENARIO;
  console.log(`scenario ${scenario}, workspace ${workspace}`);

  await activateOurExtension();
  if (scenario === "with-config") {
    await runWithConfig();
  } else if (scenario === "without-config") {
    await runWithoutConfig();
  } else {
    throw new Error(`unknown scenario ${scenario}`);
  }
}
