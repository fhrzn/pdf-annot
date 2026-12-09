import { highlightColorNames } from "../shared/colors.js";
import type { SelectionPart } from "../shared/messages.js";
import type { ReadSelection } from "./selection.js";
import { makeColorSwatch } from "./ui.js";

export type SelectionToolbarOptions = {
  getColor: () => string;
  setColor: (colorName: string) => void;
  onHighlight: (parts: SelectionPart[], colorName: string, note: string) => void;
};

export type SelectionToolbar = {
  show: (selection: ReadSelection) => void;
  hide: () => void;
  refreshColor: () => void;
};

function makeButton(id: string, label: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.id = id;
  button.textContent = label;
  return button;
}

export function createSelectionToolbar(options: SelectionToolbarOptions): SelectionToolbar {
  const element = document.createElement("div");
  element.id = "selectionToolbar";
  element.hidden = true;

  const swatchRow = document.createElement("div");
  swatchRow.className = "row";
  const swatches = new Map<string, HTMLButtonElement>();
  for (const colorName of highlightColorNames) {
    const swatch = makeColorSwatch(colorName);
    swatches.set(colorName, swatch);
    swatchRow.appendChild(swatch);
  }
  const highlightButton = makeButton("selectionHighlight", "Highlight");
  const noteButton = makeButton("selectionNote", "Note...");
  swatchRow.append(highlightButton, noteButton);

  const noteRow = document.createElement("div");
  noteRow.className = "row";
  noteRow.hidden = true;
  const noteText = document.createElement("textarea");
  noteText.id = "selectionNoteText";
  noteText.rows = 3;
  noteText.placeholder = "Write a note";
  const saveButton = makeButton("selectionNoteSave", "Save");
  const cancelButton = makeButton("selectionNoteCancel", "Cancel");
  noteRow.append(noteText, saveButton, cancelButton);

  element.append(swatchRow, noteRow);
  document.body.appendChild(element);

  // The selection is remembered here, because it disappears from the page when the note box takes the focus
  let pendingParts: SelectionPart[] = [];

  function refreshColor(): void {
    for (const [colorName, swatch] of swatches) {
      swatch.classList.toggle("active", colorName === options.getColor());
    }
  }

  function hide(): void {
    element.hidden = true;
    noteRow.hidden = true;
    noteText.value = "";
    pendingParts = [];
  }

  function show(selection: ReadSelection): void {
    pendingParts = selection.parts;
    noteRow.hidden = true;
    noteText.value = "";
    refreshColor();
    element.hidden = false;

    const left = Math.max(8, Math.min(selection.anchorRect.left, window.innerWidth - element.offsetWidth - 8));
    const top = Math.min(selection.anchorRect.bottom + 6, window.innerHeight - element.offsetHeight - 8);
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
  }

  function finish(note: string): void {
    options.onHighlight(pendingParts, options.getColor(), note);
    window.getSelection()?.removeAllRanges();
    hide();
  }

  // Pressing a button must not clear the text selection, except inside the note box where typing needs the focus
  element.addEventListener("mousedown", (event) => {
    if (!(event.target instanceof HTMLTextAreaElement)) {
      event.preventDefault();
    }
  });

  for (const [colorName, swatch] of swatches) {
    swatch.addEventListener("click", () => {
      options.setColor(colorName);
      refreshColor();
    });
  }
  highlightButton.addEventListener("click", () => finish(""));
  noteButton.addEventListener("click", () => {
    noteRow.hidden = false;
    noteText.focus();
  });
  saveButton.addEventListener("click", () => finish(noteText.value.trim()));
  cancelButton.addEventListener("click", hide);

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

  return { show, hide, refreshColor };
}
