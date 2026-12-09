import type { AnnotationInfo } from "../shared/annotationInfo.js";
import { colorNameForHex, highlightColorNames } from "../shared/colors.js";
import { describeTimes } from "./formatDate.js";
import { makeColorSwatch } from "./ui.js";

export type HighlightPopupOptions = {
  onSaveNote: (item: AnnotationInfo, note: string) => void;
  onChangeColor: (item: AnnotationInfo, colorName: string) => void;
  onDelete: (item: AnnotationInfo) => void;
};

export type HighlightPopup = {
  show: (item: AnnotationInfo, position: { left: number; top: number }) => void;
  hide: () => void;
};

function makeButton(id: string, label: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.id = id;
  button.textContent = label;
  return button;
}

export function createHighlightPopup(options: HighlightPopupOptions): HighlightPopup {
  const element = document.createElement("div");
  element.id = "highlightPopup";
  element.hidden = true;

  const meta = document.createElement("div");
  meta.className = "meta";
  const times = document.createElement("div");
  times.className = "meta";
  const swatchRow = document.createElement("div");
  swatchRow.className = "row";
  const swatches = new Map<string, HTMLButtonElement>();
  for (const colorName of highlightColorNames) {
    const swatch = makeColorSwatch(colorName);
    swatches.set(colorName, swatch);
    swatchRow.appendChild(swatch);
  }
  const noteText = document.createElement("textarea");
  noteText.id = "highlightPopupNote";
  noteText.rows = 3;
  noteText.placeholder = "Write a note";
  const buttonRow = document.createElement("div");
  buttonRow.className = "row";
  const saveButton = makeButton("highlightPopupSave", "Save note");
  const deleteButton = makeButton("highlightPopupDelete", "Delete");
  const closeButton = makeButton("highlightPopupClose", "Close");
  buttonRow.append(saveButton, deleteButton, closeButton);

  element.append(meta, times, swatchRow, noteText, buttonRow);
  document.body.appendChild(element);

  let shownItem: AnnotationInfo | undefined;

  function hide(): void {
    element.hidden = true;
    shownItem = undefined;
  }

  function show(item: AnnotationInfo, position: { left: number; top: number }): void {
    shownItem = item;
    meta.textContent = item.author === "" ? "unknown author" : item.author;
    times.textContent = describeTimes(item);
    noteText.value = item.note;
    const currentColorName = colorNameForHex(item.color);
    for (const [colorName, swatch] of swatches) {
      swatch.classList.toggle("active", colorName === currentColorName);
    }
    element.hidden = false;

    const left = Math.max(8, Math.min(position.left, window.innerWidth - element.offsetWidth - 8));
    const top = Math.max(8, Math.min(position.top, window.innerHeight - element.offsetHeight - 8));
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
  }

  for (const [colorName, swatch] of swatches) {
    swatch.addEventListener("click", () => {
      if (shownItem === undefined) {
        return;
      }
      // A note that was typed but not saved yet is saved too, because the popup closes when the list reloads
      const typedNote = noteText.value.trim();
      if (typedNote !== shownItem.note) {
        options.onSaveNote(shownItem, typedNote);
      }
      if (colorName !== colorNameForHex(shownItem.color)) {
        options.onChangeColor(shownItem, colorName);
      }
      hide();
    });
  }

  saveButton.addEventListener("click", () => {
    if (shownItem !== undefined) {
      options.onSaveNote(shownItem, noteText.value.trim());
    }
    hide();
  });
  deleteButton.addEventListener("click", () => {
    if (shownItem !== undefined) {
      options.onDelete(shownItem);
    }
    hide();
  });
  closeButton.addEventListener("click", hide);

  document.addEventListener("mousedown", (event) => {
    if (!element.hidden && !element.contains(event.target as Node)) {
      hide();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      hide();
    }
  });

  return { show, hide };
}
