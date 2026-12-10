import type { AnnotationInfo, AnnotationTarget } from "./annotationInfo.js";
import type { PageQuad } from "./geometry.js";

// The part of a text selection that lies on one page
export type SelectionPart = {
  pageNumber: number;
  text: string;
  quads: PageQuad[];
};

// Milliseconds counted from the moment the viewer received the file, except messageDelayMs, which is how long the message was on its way
export type LoadTimings = {
  messageDelayMs: number;
  parsedMs: number;
  firstPageRenderedMs: number;
  highlightsCountedMs: number;
  bytesReadWhenParsed: number;
  fileBytes: number;
  jsHeapMegabytes: number;
};

export type WebviewToHostMessage =
  | { type: "ready" }
  | { type: "error"; message: string }
  | { type: "loaded"; pageCount: number; annotationCount: number; page: number; scrollTop: number; scaleValue: string }
  | { type: "addHighlight"; parts: SelectionPart[]; color: string; note: string }
  | { type: "deleteHighlight"; target: AnnotationTarget }
  | { type: "updateNote"; target: AnnotationTarget; note: string }
  | { type: "updateColor"; target: AnnotationTarget; color: string }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "loadTimings"; timings: LoadTimings };

export type HostToWebviewMessage =
  | { type: "load"; url: string; sentAt: number }
  | { type: "annotations"; items: AnnotationInfo[] }
  | { type: "historyState"; canUndo: boolean; canRedo: boolean }
  | { type: "status"; message: string };
