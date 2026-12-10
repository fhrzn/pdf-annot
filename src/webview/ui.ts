import { colorToHex, highlightColorNames, highlightColors } from "../shared/colors.js";
import { sortOrderLabels } from "../shared/sortAnnotations.js";
import type { SortOrder } from "../shared/sortAnnotations.js";
import { zoomPercentOptions } from "../shared/zoom.js";
import { arrowLeftIcon, arrowRightIcon, noteIcon, redoIcon, undoIcon } from "./icons.js";

export type UiElements = {
  container: HTMLDivElement;
  statusMessage: HTMLSpanElement;
  zoomOut: HTMLButtonElement;
  zoomIn: HTMLButtonElement;
  zoomSelect: HTMLSelectElement;
  pagePrevious: HTMLButtonElement;
  pageNext: HTMLButtonElement;
  pageInput: HTMLInputElement;
  pageCount: HTMLSpanElement;
  colorButtons: Map<string, HTMLButtonElement>;
  autoHighlight: HTMLInputElement;
  undo: HTMLButtonElement;
  redo: HTMLButtonElement;
  sidebarToggle: HTMLButtonElement;
  sidebarSort: HTMLSelectElement;
  sidebarList: HTMLDivElement;
};

function makeButton(id: string, label: string, title: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.id = id;
  button.textContent = label;
  button.title = title;
  return button;
}

function makeIconButton(id: string, icon: string, title: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.id = id;
  button.innerHTML = icon;
  button.title = title;
  button.setAttribute("aria-label", title);
  button.classList.add("iconButton");
  return button;
}

export function makeColorSwatch(colorName: string): HTMLButtonElement {
  const swatch = document.createElement("button");
  swatch.className = "swatch";
  swatch.title = colorName;
  swatch.dataset.color = colorName;
  swatch.style.background = colorToHex(highlightColors[colorName]);
  return swatch;
}

function makeZoomSelect(): HTMLSelectElement {
  const select = document.createElement("select");
  select.id = "zoomSelect";
  select.title = "Zoom";

  const fitOptions: [string, string][] = [
    ["page-width", "Fit width"],
    ["page-fit", "Fit page"],
  ];
  for (const [value, label] of fitOptions) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    option.dataset.label = label;
    select.appendChild(option);
  }
  for (const percent of zoomPercentOptions) {
    const option = document.createElement("option");
    option.value = String(percent / 100);
    option.textContent = `${percent}%`;
    option.dataset.percent = String(percent);
    select.appendChild(option);
  }
  const customOption = document.createElement("option");
  customOption.value = "custom";
  customOption.hidden = true;
  select.appendChild(customOption);
  return select;
}

function makeGroup(...children: HTMLElement[]): HTMLSpanElement {
  const group = document.createElement("span");
  group.className = "toolbarGroup";
  group.append(...children);
  return group;
}

export function buildUi(root: HTMLElement): UiElements {
  const toolbar = document.createElement("div");
  toolbar.id = "toolbar";

  const zoomOut = makeButton("zoomOut", "-", "Zoom out");
  const zoomIn = makeButton("zoomIn", "+", "Zoom in");
  const zoomSelect = makeZoomSelect();

  const pagePrevious = makeIconButton("pagePrevious", arrowLeftIcon, "Previous page");
  const pageNext = makeIconButton("pageNext", arrowRightIcon, "Next page");
  const pageInput = document.createElement("input");
  pageInput.id = "pageInput";
  pageInput.type = "text";
  pageInput.title = "Type a page number, or choose one from the list";
  pageInput.autocomplete = "off";
  const pageCount = document.createElement("span");
  pageCount.id = "pageCount";

  const colorPicker = document.createElement("span");
  colorPicker.id = "colorPicker";
  const colorButtons = new Map<string, HTMLButtonElement>();
  for (const colorName of highlightColorNames) {
    const swatch = makeColorSwatch(colorName);
    colorButtons.set(colorName, swatch);
    colorPicker.appendChild(swatch);
  }

  const autoHighlightLabel = document.createElement("label");
  autoHighlightLabel.title = "Highlight text as soon as you select it";
  const autoHighlight = document.createElement("input");
  autoHighlight.type = "checkbox";
  autoHighlight.id = "autoHighlight";
  autoHighlightLabel.append(autoHighlight, " Auto-highlight");

  const undo = makeIconButton("undo", undoIcon, "Undo");
  const redo = makeIconButton("redo", redoIcon, "Redo");
  undo.disabled = true;
  redo.disabled = true;
  const sidebarToggle = makeIconButton("sidebarToggle", noteIcon, "Show or hide the list of annotations");

  const statusMessage = document.createElement("span");
  statusMessage.id = "statusMessage";

  toolbar.append(
    makeGroup(zoomOut, zoomSelect, zoomIn),
    makeGroup(pagePrevious, pageInput, pageCount, pageNext),
    makeGroup(colorPicker, autoHighlightLabel),
    makeGroup(undo, redo, sidebarToggle),
    statusMessage,
  );

  const container = document.createElement("div");
  container.id = "viewerContainer";
  const viewer = document.createElement("div");
  viewer.id = "viewer";
  viewer.className = "pdfViewer";
  container.appendChild(viewer);

  const sidebar = document.createElement("div");
  sidebar.id = "sidebar";
  const sidebarHeader = document.createElement("div");
  sidebarHeader.id = "sidebarHeader";
  const sidebarSort = document.createElement("select");
  sidebarSort.id = "sidebarSort";
  sidebarSort.title = "Order of the annotations";
  for (const [value, label] of Object.entries(sortOrderLabels) as [SortOrder, string][]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    sidebarSort.appendChild(option);
  }
  sidebarHeader.appendChild(sidebarSort);
  const sidebarList = document.createElement("div");
  sidebarList.id = "sidebarList";
  sidebar.append(sidebarHeader, sidebarList);

  root.append(toolbar, container, sidebar);
  return { container, statusMessage, zoomOut, zoomIn, zoomSelect, pagePrevious, pageNext, pageInput, pageCount, colorButtons, autoHighlight, undo, redo, sidebarToggle, sidebarSort, sidebarList };
}
