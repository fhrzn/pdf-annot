import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as vscode from "vscode";
import type { StoredHighlight } from "../core/annotationEdits.js";
import type { AnnotationInfo, AnnotationTarget } from "../shared/annotationInfo.js";
import type { HostToWebviewMessage, LoadTimings, WebviewToHostMessage } from "../shared/messages.js";

export type ViewerLoadedEvent = {
  uri: string;
  pageCount: number;
  annotationCount: number;
  page: number;
  scrollTop: number;
};

export type AnnotationsSentEvent = {
  uri: string;
  items: AnnotationInfo[];
};

export type LoadTimingsEvent = {
  uri: string;
  timings: LoadTimings;
};

type SessionEvents = {
  onLoaded: (event: ViewerLoadedEvent) => void;
  onLoadTimings: (event: LoadTimingsEvent) => void;
  onAnnotationsSent: (event: AnnotationsSentEvent) => void;
};

type CoreModules = {
  edits: typeof import("../core/annotationEdits.js");
  listing: typeof import("../core/listAnnotations.js");
  opening: typeof import("../core/openPdf.js");
};

type HistoryEntry = {
  action: "added" | "removed";
  highlights: StoredHighlight[];
};

const reloadDelayMs = 200;

let loadedCore: Promise<CoreModules> | undefined;

// The core is loaded from the compiled files in dist/core with a dynamic import, because it uses mupdf,
// and mupdf is an ES module that cannot be bundled into the CommonJS extension file
function loadCore(extensionUri: vscode.Uri): Promise<CoreModules> {
  if (loadedCore === undefined) {
    const loadModule = (fileName: string) => import(pathToFileURL(path.join(extensionUri.fsPath, "dist", "core", fileName)).href);
    loadedCore = Promise.all([loadModule("annotationEdits.js"), loadModule("listAnnotations.js"), loadModule("openPdf.js")]).then(
      ([edits, listing, opening]) => ({ edits, listing, opening }),
    );
  }
  return loadedCore;
}

export class ViewerSession {
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private writeQueue: Promise<void> = Promise.resolve();
  private lastSentSignature = "";
  private reloadTimer: NodeJS.Timeout | undefined;

  constructor(
    private readonly uri: vscode.Uri,
    private readonly webview: vscode.Webview,
    private readonly extensionUri: vscode.Uri,
    private readonly events: SessionEvents,
  ) {}

  private post(message: HostToWebviewMessage): Thenable<boolean> {
    return this.webview.postMessage(message);
  }

  private authorName(): string {
    const configuredName = vscode.workspace.getConfiguration("pdfannot").get<string>("author")?.trim();
    return configuredName ? configuredName : os.userInfo().username;
  }

  private async postHistoryState(): Promise<void> {
    await this.post({ type: "historyState", canUndo: this.undoStack.length > 0, canRedo: this.redoStack.length > 0 });
  }

  // The viewer reads the file itself from this address. The file signature in the address makes sure it never shows a cached older copy
  private webviewUrlOf(fileSignature: string): string {
    return this.webview.asWebviewUri(this.uri).with({ query: fileSignature }).toString();
  }

  async sendFile(): Promise<void> {
    // The file signature is taken before reading, so a change made while reading is noticed by the next check
    const fileStat = await vscode.workspace.fs.stat(this.uri);
    const fileSignature = `${fileStat.mtime}:${fileStat.size}`;
    this.lastSentSignature = fileSignature;
    await this.post({ type: "load", url: this.webviewUrlOf(fileSignature), sentAt: Date.now() });

    const core = await loadCore(this.extensionUri);
    let items: AnnotationInfo[] = [];
    try {
      const { pdf } = core.opening.openPdf(this.uri.fsPath);
      items = core.listing.listAnnotations(pdf);
    } catch (error) {
      await this.post({ type: "status", message: `Could not read the annotations: ${(error as Error).message}` });
    }
    await this.post({ type: "annotations", items });
    this.events.onAnnotationsSent({ uri: this.uri.toString(), items });
    await this.postHistoryState();
  }

  // A file is often changed several times in a row while it is being written, so wait until it is quiet
  reloadSoon(): void {
    clearTimeout(this.reloadTimer);
    this.reloadTimer = setTimeout(() => this.reloadIfChanged(), reloadDelayMs);
  }

  private async reloadIfChanged(): Promise<void> {
    try {
      const fileStat = await vscode.workspace.fs.stat(this.uri);
      // Our own writes already sent the new file, so a change with the same signature is skipped
      if (`${fileStat.mtime}:${fileStat.size}` !== this.lastSentSignature) {
        await this.sendFile();
      }
    } catch {
      // The file may be missing for a moment while it is being replaced, the next change event will try again
    }
  }

  dispose(): void {
    clearTimeout(this.reloadTimer);
  }

  private enqueue(task: () => Promise<void>): void {
    this.writeQueue = this.writeQueue.then(task).catch(async (error: Error) => {
      await this.post({ type: "status", message: error.message });
      vscode.window.showErrorMessage(`pdfannot: ${error.message}`);
    });
  }

  handleMessage(message: WebviewToHostMessage): void {
    if (message.type === "ready") {
      this.enqueue(() => this.sendFile());
    } else if (message.type === "loaded") {
      this.events.onLoaded({ ...message, uri: this.uri.toString() });
    } else if (message.type === "loadTimings") {
      this.events.onLoadTimings({ uri: this.uri.toString(), timings: message.timings });
    } else if (message.type === "error") {
      vscode.window.showErrorMessage(`pdfannot could not show the PDF: ${message.message}`);
    } else if (message.type === "addHighlight") {
      this.enqueue(() => this.addHighlight(message));
    } else if (message.type === "deleteHighlight") {
      this.enqueue(() => this.deleteHighlight(message.target));
    } else if (message.type === "updateNote") {
      this.enqueue(() => this.updateNote(message.target, message.note));
    } else if (message.type === "updateColor") {
      this.enqueue(() => this.updateColor(message.target, message.color));
    } else if (message.type === "undo") {
      this.enqueue(() => this.undo());
    } else if (message.type === "redo") {
      this.enqueue(() => this.redo());
    }
  }

  private async addHighlight(message: Extract<WebviewToHostMessage, { type: "addHighlight" }>): Promise<void> {
    const core = await loadCore(this.extensionUri);
    const addedHighlights = await core.edits.addHighlightsFromSelection(this.uri.fsPath, {
      parts: message.parts,
      color: message.color,
      note: message.note,
      author: this.authorName(),
    });
    this.undoStack.push({ action: "added", highlights: addedHighlights });
    this.redoStack = [];
    await this.sendFile();
  }

  private async deleteHighlight(target: AnnotationTarget): Promise<void> {
    const core = await loadCore(this.extensionUri);
    const removedHighlights = await core.edits.removeHighlights(this.uri.fsPath, [target]);
    if (removedHighlights.length === 0) {
      await this.post({ type: "status", message: "That highlight is no longer in the file" });
    } else {
      this.undoStack.push({ action: "removed", highlights: removedHighlights });
      this.redoStack = [];
    }
    await this.sendFile();
  }

  private async updateNote(target: AnnotationTarget, note: string): Promise<void> {
    const core = await loadCore(this.extensionUri);
    const updatedHighlights = await core.edits.updateHighlightNote(this.uri.fsPath, target, note);
    if (updatedHighlights.length === 0) {
      await this.post({ type: "status", message: "That highlight is no longer in the file" });
    }
    await this.sendFile();
  }

  private async updateColor(target: AnnotationTarget, color: string): Promise<void> {
    const core = await loadCore(this.extensionUri);
    const updatedHighlights = await core.edits.updateHighlightColor(this.uri.fsPath, target, color);
    if (updatedHighlights.length === 0) {
      await this.post({ type: "status", message: "That highlight is no longer in the file" });
    }
    await this.sendFile();
  }

  private async addBack(highlights: StoredHighlight[]): Promise<StoredHighlight[]> {
    const core = await loadCore(this.extensionUri);
    return core.edits.restoreHighlights(this.uri.fsPath, highlights);
  }

  private async takeOut(highlights: StoredHighlight[]): Promise<StoredHighlight[]> {
    const core = await loadCore(this.extensionUri);
    const targets = highlights.map((highlight) => ({ id: highlight.id, pageNumber: highlight.pageNumber }));
    return core.edits.removeHighlights(this.uri.fsPath, targets);
  }

  // Undoing an added highlight takes it out, and undoing a removed highlight puts it back
  private async undo(): Promise<void> {
    const entry = this.undoStack.pop();
    if (entry === undefined) {
      await this.post({ type: "status", message: "Nothing to undo" });
      return;
    }

    const changedHighlights = entry.action === "added" ? await this.takeOut(entry.highlights) : await this.addBack(entry.highlights);
    if (changedHighlights.length === 0) {
      await this.post({ type: "status", message: "That highlight is no longer in the file" });
    } else {
      this.redoStack.push({ action: entry.action, highlights: changedHighlights });
    }
    await this.sendFile();
  }

  private async redo(): Promise<void> {
    const entry = this.redoStack.pop();
    if (entry === undefined) {
      await this.post({ type: "status", message: "Nothing to redo" });
      return;
    }

    const changedHighlights = entry.action === "added" ? await this.addBack(entry.highlights) : await this.takeOut(entry.highlights);
    this.undoStack.push({ action: entry.action, highlights: changedHighlights });
    await this.sendFile();
  }
}
