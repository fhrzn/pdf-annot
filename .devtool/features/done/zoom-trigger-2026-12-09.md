---
id: "zoom-trigger-2026-12-09"
status: "done"
priority: "low"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T06:46:37.364Z"
modified: "2026-12-09T07:08:48.729Z"
completedAt: "2026-12-09T07:08:48.729Z"
labels: []
order: "a1G"
---
# zoom trigger

- [x] add the percentage of zoom view in the toolbar

  - [x] add several options of view percentage for user to choose

- [x] add dropdown of page selection

  - [x] add the next and back button as well (use right and left arrow)

  - [x] allow the user to type which page they want to jump

- [x] make the spacing between toolbar menu larger

- [x] enable to zoom by pressing cmd / ctrl + scroll up / down

## Done

- **Zoom:** a drop-down in the toolbar shows the zoom as a percentage. Choices: Fit width, Fit page (both show their current percentage, for example "Fit width (164%)"), then 50%, 75%, 100%, 125%, 150%, 200%, 300%, 400%. The `-` and `+` buttons still work, and a zoom between the choices is shown as its own percentage, for example "170%". The old "Fit width" button is now a choice in the drop-down.
- **Pages:** a page box with arrow buttons on both sides (previous, next) and "/ 19". Click the box to get the list of all pages and pick one, or type a page number and press Enter. A number outside the document goes to the nearest page, and text that is not a number is ignored. The arrows are disabled on the first and last page.
- **Arrow keys:** the Left and Right keys turn the page too. They do nothing while you type in a box, and when the page is zoomed wider than the window, because then they are needed to scroll sideways. This was my reading of "(use right and left arrow)". The buttons use arrow icons.
- **Spacing:** the toolbar groups (zoom, pages, colors, history) are 24 px apart instead of 8 px.
- **Cmd / Ctrl + scroll:** zooms in and out around the mouse. A plain scroll still scrolls. One mouse wheel step changes the zoom by about a quarter at most, so it does not jump; a trackpad pinch works the same way.
- The page list is a small menu of my own, not the browser's `datalist`. The `datalist` took the keyboard focus away while typing, so Enter did nothing.

## Evidence

Run from the project root (`/Users/affahrizain/projects/pdfannot`). Each command builds first.

```
$ npm test
# tests 68
# pass 68
# fail 0

$ npm run test:viewer
# tests 31
# pass 31
# fail 0

$ npm run test:integration
21 PASS lines, 0 failures
```

```
ok the toolbar shows the zoom as a percentage, with a list of zoom options to choose from
ok the page box shows the page, the arrow buttons turn the page, and a typed page number jumps there
ok the left and right arrow keys turn the page, except while typing or when the page can be scrolled sideways
ok Command or Control with the scroll wheel zooms in and out, and a plain scroll does not
ok the toolbar groups are spaced well apart
ok a typed page number is read, and one outside the document goes to the nearest page
ok one big mouse wheel step changes the zoom by at most about a quarter
# zoom label at start: Fit width (164%) | after zoom in: 170% | fit page: Fit page (97%)
# scale | start 1.638709971094977 plain 1.638709971094977 ctrl in 2.1 cmd in 2.7 ctrl out 2.1
# gaps between toolbar groups (px): [24,24,24]
```

Screenshots written by the viewer test: `dist/viewer-test-output/toolbar.png` and `dist/viewer-test-output/page-menu.png`.

Proves: the zoom percentage and the options work, the page box and arrows move through the document, and Cmd/Ctrl + scroll zooms while a plain scroll does not. The wheel test sends the wheel events from code, so a real trackpad pinch is not tested.

To try it by hand: open a PDF in the viewer, choose 150% from the zoom list, click the page box and pick a page, press the Right arrow key, and hold Cmd (Mac) or Ctrl while scrolling.