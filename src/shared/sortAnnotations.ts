import type { AnnotationInfo } from "./annotationInfo.js";

export type SortOrder = "reading" | "newest" | "oldest";

export const sortOrderLabels: Record<SortOrder, string> = {
  reading: "Reading order",
  newest: "Newest first",
  oldest: "Oldest first",
};

export function isSortOrder(value: unknown): value is SortOrder {
  return value === "reading" || value === "newest" || value === "oldest";
}

function latestChangeOf(item: AnnotationInfo): string {
  return item.modified === "" ? item.created : item.modified;
}

function compareInReadingOrder(first: AnnotationInfo, second: AnnotationInfo): number {
  return first.pageNumber - second.pageNumber || first.bounds[1] - second.bounds[1];
}

// Annotations without a date always go last. The dates are in the ISO format, so comparing them as text sorts them in time order
function compareByDate(first: AnnotationInfo, second: AnnotationInfo, order: "newest" | "oldest"): number {
  const firstDate = latestChangeOf(first);
  const secondDate = latestChangeOf(second);
  if (firstDate === secondDate) {
    return 0;
  }
  if (firstDate === "") {
    return 1;
  }
  if (secondDate === "") {
    return -1;
  }
  const firstIsLater = firstDate > secondDate;
  const firstComesFirst = order === "newest" ? firstIsLater : !firstIsLater;
  return firstComesFirst ? -1 : 1;
}

// Sorting keeps equal items in the order they had, so annotations with the same time stay in reading order
export function sortAnnotations(items: AnnotationInfo[], order: SortOrder): AnnotationInfo[] {
  const itemsInReadingOrder = [...items].sort(compareInReadingOrder);
  if (order === "reading") {
    return itemsInReadingOrder;
  }
  return itemsInReadingOrder.sort((first, second) => compareByDate(first, second, order));
}
