import type { AnnotationInfo } from "../shared/annotationInfo.js";

export function formatDate(isoText: string): string {
  if (isoText === "") {
    return "";
  }
  return new Date(isoText).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

// The dates are saved with a precision of one second, so a note edited in the same minute still counts as edited
export function describeTimes(item: AnnotationInfo): string {
  if (item.created === "" && item.modified === "") {
    return "No date saved";
  }
  const added = item.created === "" ? item.modified : item.created;
  const wasEdited = item.modified !== "" && item.modified !== added;
  return wasEdited ? `Added ${formatDate(added)} · edited ${formatDate(item.modified)}` : `Added ${formatDate(added)}`;
}
