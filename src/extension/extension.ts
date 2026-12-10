import * as vscode from "vscode";
import { PdfViewerProvider } from "./pdfViewerProvider.js";

export function activate(context: vscode.ExtensionContext) {
  const provider = new PdfViewerProvider(context.extensionUri);

  const registration = vscode.window.registerCustomEditorProvider(PdfViewerProvider.viewType, provider, {
    webviewOptions: { retainContextWhenHidden: true },
    supportsMultipleEditorsPerDocument: false,
  });
  context.subscriptions.push(registration);

  // The integration tests use this to follow what the viewer does and to send it messages
  return {
    onViewerLoaded: provider.onViewerLoaded,
    onLoadTimings: provider.onLoadTimings,
    onAnnotationsSent: provider.onAnnotationsSent,
    simulateWebviewMessage: provider.simulateWebviewMessage.bind(provider),
  };
}

export function deactivate() {}
