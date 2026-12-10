import type { AnnotationInfo } from "../shared/annotationInfo.js";
import { sortAnnotations } from "../shared/sortAnnotations.js";
import type { SortOrder } from "../shared/sortAnnotations.js";
import { describeTimes } from "./formatDate.js";
import { trashIcon } from "./icons.js";

export type SidebarHandlers = {
  onJump: (item: AnnotationInfo) => void;
  onDelete: (item: AnnotationInfo) => void;
};

function describeAuthorAndPage(item: AnnotationInfo): string {
  const author = item.author === "" ? "unknown author" : item.author;
  return `p.${item.pageNumber} · ${author}`;
}

export function renderSidebar(listElement: HTMLElement, items: AnnotationInfo[], handlers: SidebarHandlers, sortOrder: SortOrder): void {
  listElement.replaceChildren();

  if (items.length === 0) {
    const emptyMessage = document.createElement("div");
    emptyMessage.className = "sidebarEmpty";
    emptyMessage.textContent = "No annotations yet";
    listElement.appendChild(emptyMessage);
    return;
  }

  for (const item of sortAnnotations(items, sortOrder)) {
    const row = document.createElement("div");
    row.className = "sidebarItem";
    row.dataset.annotationId = item.id;

    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = item.color === "" ? "#999999" : item.color;

    const details = document.createElement("div");
    details.className = "details";
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = describeAuthorAndPage(item);
    const times = document.createElement("div");
    times.className = "times";
    times.textContent = describeTimes(item);
    details.append(meta, times);

    if (item.text !== "") {
      const quote = document.createElement("div");
      quote.className = "quote";
      quote.textContent = item.text.length > 140 ? `${item.text.slice(0, 140)}...` : item.text;
      details.appendChild(quote);
    }
    if (item.note !== "") {
      const note = document.createElement("div");
      note.className = "note";
      note.textContent = item.note;
      details.appendChild(note);
    }

    row.append(dot, details);
    if (item.type === "Highlight") {
      const deleteButton = document.createElement("button");
      deleteButton.className = "deleteButton";
      deleteButton.innerHTML = trashIcon;
      deleteButton.title = "Delete this highlight";
      deleteButton.setAttribute("aria-label", "Delete this highlight");
      deleteButton.addEventListener("click", (event) => {
        event.stopPropagation();
        handlers.onDelete(item);
      });
      row.appendChild(deleteButton);
    }
    row.addEventListener("click", () => handlers.onJump(item));
    listElement.appendChild(row);
  }
}
