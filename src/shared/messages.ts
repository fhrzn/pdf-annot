import type { AnnotationInfo, AnnotationTarget } from "./annotationInfo.js";
import type { PageQuad } from "./geometry.js";

// The part of a text selection that lies on one page
export type SelectionPart = {
  pageNumber: number;
  text: string;
  quads: PageQuad[];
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
  | { type: "redo" };

export type HostToWebviewMessage =
  | { type: "load"; base64: string }
  | { type: "annotations"; items: AnnotationInfo[] }
  | { type: "historyState"; canUndo: boolean; canRedo: boolean }
  | { type: "status"; message: string };
