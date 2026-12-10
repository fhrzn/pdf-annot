import path from "node:path";
import * as vscode from "vscode";
import type { WebviewToHostMessage } from "../shared/messages.js";
import { ViewerSession } from "./viewerSession.js";
import type { AnnotationsSentEvent, LoadTimingsEvent, ViewerLoadedEvent } from "./viewerSession.js";

export type { AnnotationsSentEvent, LoadTimingsEvent, ViewerLoadedEvent };

export class PdfViewerProvider implements vscode.CustomReadonlyEditorProvider {
  static readonly viewType = "pdfannot.viewer";

  private readonly viewerLoadedEmitter = new vscode.EventEmitter<ViewerLoadedEvent>();
  readonly onViewerLoaded = this.viewerLoadedEmitter.event;

  private readonly loadTimingsEmitter = new vscode.EventEmitter<LoadTimingsEvent>();
  readonly onLoadTimings = this.loadTimingsEmitter.event;

  private readonly annotationsSentEmitter = new vscode.EventEmitter<AnnotationsSentEvent>();
  readonly onAnnotationsSent = this.annotationsSentEmitter.event;

  private readonly sessions = new Map<string, ViewerSession>();

  constructor(private readonly extensionUri: vscode.Uri) {}

  openCustomDocument(uri: vscode.Uri): vscode.CustomDocument {
    return { uri, dispose() {} };
  }

  // Lets the integration tests send the same messages the webview sends
  simulateWebviewMessage(uri: vscode.Uri, message: WebviewToHostMessage): void {
    const session = this.sessions.get(uri.toString());
    if (session === undefined) {
      throw new Error(`no open viewer for ${uri.toString()}`);
    }
    session.handleMessage(message);
  }

  async resolveCustomEditor(document: vscode.CustomDocument, webviewPanel: vscode.WebviewPanel): Promise<void> {
    const webviewFolder = vscode.Uri.joinPath(this.extensionUri, "dist", "webview");
    const pdfFolder = vscode.Uri.file(path.dirname(document.uri.fsPath));
    webviewPanel.webview.options = { enableScripts: true, localResourceRoots: [webviewFolder, pdfFolder] };
    webviewPanel.webview.html = this.buildHtml(webviewPanel.webview, webviewFolder);

    const session = new ViewerSession(document.uri, webviewPanel.webview, this.extensionUri, {
      onLoaded: (event) => this.viewerLoadedEmitter.fire(event),
      onLoadTimings: (event) => this.loadTimingsEmitter.fire(event),
      onAnnotationsSent: (event) => this.annotationsSentEmitter.fire(event),
    });
    this.sessions.set(document.uri.toString(), session);
    webviewPanel.webview.onDidReceiveMessage((message: WebviewToHostMessage) => session.handleMessage(message));

    const fileName = path.basename(document.uri.fsPath);
    const folder = vscode.Uri.file(path.dirname(document.uri.fsPath));
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, fileName));
    watcher.onDidChange(() => session.reloadSoon());
    watcher.onDidCreate(() => session.reloadSoon());

    webviewPanel.onDidDispose(() => {
      session.dispose();
      watcher.dispose();
      this.sessions.delete(document.uri.toString());
    });
  }

  private buildHtml(webview: vscode.Webview, webviewFolder: vscode.Uri): string {
    const fileUri = (fileName: string) => webview.asWebviewUri(vscode.Uri.joinPath(webviewFolder, fileName));
    const contentSecurityPolicy = [
      "default-src 'none'",
      `img-src ${webview.cspSource} data: blob:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src ${webview.cspSource} 'wasm-unsafe-eval'`,
      "worker-src blob:",
      `font-src ${webview.cspSource} data:`,
      `connect-src ${webview.cspSource} data: blob:`,
    ].join("; ");

    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy}" />
    <link rel="stylesheet" href="${fileUri("pdf_viewer.css")}" />
    <link rel="stylesheet" href="${fileUri("viewer.css")}" />
  </head>
  <body data-worker-url="${fileUri("pdf.worker.mjs")}" data-pdfjs-data-url="${fileUri("pdfjs")}">
    <div id="root"></div>
    <script type="module" src="${fileUri("main.js")}"></script>
  </body>
</html>`;
  }
}
