export type AnnotationInfo = {
  id: string;
  pageNumber: number;
  type: string;
  author: string;
  note: string;
  text: string;
  color: string;
  bounds: [number, number, number, number];
  quads: number[][];
  created: string;
  modified: string;
};

// Points at one annotation. A highlight made by another tool has no id, so its page and position are used instead
export type AnnotationTarget = {
  id: string;
  pageNumber: number;
  bounds?: [number, number, number, number];
};

export function targetOf(item: AnnotationInfo): AnnotationTarget {
  return { id: item.id, pageNumber: item.pageNumber, bounds: item.bounds };
}
