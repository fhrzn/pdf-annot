import { parsePageNumber } from "../shared/zoom.js";

export type PageMenuOptions = {
  input: HTMLInputElement;
  getPageCount: () => number;
  getCurrentPage: () => number;
  onChoose: (pageNumber: number) => void;
};

// A list of all pages under the page box. It is built here instead of using the browser's datalist,
// because the datalist takes the keyboard focus away from the box while the reader is typing
export function createPageMenu(options: PageMenuOptions): void {
  const menu = document.createElement("div");
  menu.id = "pageMenu";
  menu.hidden = true;
  document.body.appendChild(menu);

  function markPage(pageNumber: number): void {
    for (const item of menu.querySelectorAll<HTMLElement>(".pageMenuItem")) {
      const isMarked = item.dataset.page === String(pageNumber);
      item.classList.toggle("active", isMarked);
      if (isMarked) {
        item.scrollIntoView({ block: "nearest" });
      }
    }
  }

  function open(): void {
    const items: HTMLElement[] = [];
    for (let pageNumber = 1; pageNumber <= options.getPageCount(); pageNumber++) {
      const item = document.createElement("div");
      item.className = "pageMenuItem";
      item.dataset.page = String(pageNumber);
      item.textContent = String(pageNumber);
      item.addEventListener("click", () => {
        options.onChoose(pageNumber);
        options.input.blur();
      });
      items.push(item);
    }
    menu.replaceChildren(...items);

    const inputBox = options.input.getBoundingClientRect();
    menu.style.left = `${inputBox.left}px`;
    menu.style.top = `${inputBox.bottom + 2}px`;
    menu.style.minWidth = `${inputBox.width}px`;
    menu.hidden = false;
    markPage(options.getCurrentPage());
  }

  function close(): void {
    menu.hidden = true;
  }

  // Pressing an item must not take the focus from the box, because that would close the list before the click arrives
  menu.addEventListener("mousedown", (event) => event.preventDefault());

  options.input.addEventListener("focus", open);
  options.input.addEventListener("blur", close);
  options.input.addEventListener("input", () => {
    const typedPage = parsePageNumber(options.input.value, options.getPageCount());
    if (typedPage !== undefined) {
      markPage(typedPage);
    }
  });
  options.input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      options.input.blur();
    }
  });
}
