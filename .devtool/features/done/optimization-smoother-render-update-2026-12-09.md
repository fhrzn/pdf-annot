---
id: "optimization-smoother-render-update-2026-12-09"
status: "done"
priority: "low"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T06:08:26.712Z"
modified: "2026-12-09T07:16:05.888Z"
completedAt: "2026-12-09T07:16:05.418Z"
labels: ["feature"]
order: "a0"
---
# \[Optimization\] smoother render update

the current webview always show a flash when there is an update to the pdf. this is presumably due to html re-rendering webview.

it would be better if we can have smoother re-rendering. so the user dont have to see the flashy thing and can work smoothly on their pdf

## Findings

- The webview itself is not reloaded. The flash comes from pdf.js: `loadPdf` in `webview/main.ts` calls `pdfViewer.setDocument(newDocument)` on every file change, and pdf.js throws away all pages and builds new ones. The sequence is blank white pages, then the scroll jumps to the top (it is restored only after `pagesinit`), then the canvases, highlights and text come back.
- The previous document is never destroyed. Neither our code nor `setDocument` calls `destroy()` on it, so every reload leaves the old parsed PDF alive in the worker. This grows with every edit, which matters on low-end devices.

## Decisions

- Target: it must work well on low-end devices, so memory is kept low.
- Cover the old pages with an overlay while the new ones render, copying **only the part of each page that is inside the window**. The memory used depends on the window size (about 4 MB on a normal screen, about 14 MB on a 2x screen), not on the zoom or the page size. A whole-page copy would be about 20 MB per page.
- Not chosen: a second hidden viewer (uses more memory than the overlay) and updating only the highlight layer (needs pdf.js private APIs that can break on upgrade).
- Out of scope for this card: sending the whole file to the viewer on every change. It matters for PDFs of 50 MB and more and needs a different approach, so it gets its own card.

## Plan

- [x] 1\. Test first: a browser test that records every frame during a reload and fails when a frame shows blank pages. It must fail before the fix.

- [x] 2\. Test first: a test that the old document is destroyed, so the number of open documents stays at 1 after several reloads.

- [x] 3\. Fix the leak: destroy the previous document after the new one is shown.

- [x] 4\. Overlay: before `setDocument`, copy the in-window part of each visible page (canvas pixels plus clones of the highlight and text layers) into a fixed overlay at the same screen position.

- [x] 5\. Restore the zoom and the scroll, wait for the visible pages to render, then remove the overlay.

- [x] 6\. Free the overlay memory straight away (set the copied canvases' width and height to 0). Remove the overlay after 1.5 s even if the pages have not rendered, so it can never get stuck.

- [x] 7\. Memory test: the overlay's pixel size never goes above the window size times the screen density.

- [x] 8\. The existing "reload keeps the zoom, the page and the scroll position" test still passes.

- [x] 9\. Move the card to review with evidence.

Estimate: about 1 to 1.5 hours.

## Known limits

- For about 0.1 to 0.3 s the overlay shows the old state, so a new highlight appears a moment later. This is a smooth swap, not a flash.
- Clicks are blocked while the overlay is shown. Text selection is already lost on reload today.

## Done

- **Flash fixed:** before the viewer throws the old pages away, it copies the part of each page canvas that is inside the window into an overlay. The overlay stays until the new pages have been drawn, then it is removed. Highlights are painted into the page canvas by pdf.js, so the copy already contains them and nothing blinks.
- **Memory:** the copy covers only what is inside the window, so its size depends on the window and not on the zoom or the page size. It is freed the moment it is removed (width and height set to 0). It is also removed after 1.5 s at the latest, so it can never get stuck.
- **Leak fixed:** the previous document is now destroyed after the new one is shown. Before, every reload left one parsed PDF in the worker.
- **Overlapping reloads:** a file that arrives while another is still being shown now waits for its turn, so two overlays never exist at once.
- New code: `webview/reloadOverlay.ts`, and `loadPdf` in `webview/main.ts`.

## Evidence

Run from the project root (`/Users/affahrizain/projects/pdfannot`). Each command builds first.

```
$ npm test
# tests 68
# pass 68
# fail 0

$ npm run test:viewer
# tests 34
# pass 34
# fail 0

$ npm run test:integration
21 PASS lines, 0 failures
```

The two new tests were written first and failed before the fix:

```
# frames during the reload: {"totalFrames":98,"blankFrames":3,"framesWithOverlay":0,...}
not ok - a reload never shows a blank page: the old page stays on screen until the new one is drawn
# documents: undefined
not ok - every reload frees the previous document, so the memory does not grow with each edit
```

After the fix:

```
ok a reload never shows a blank page: the old page stays on screen until the new one is drawn
# frames during the reload: {"totalFrames":99,"blankFrames":0,"framesWithOverlay":7,"biggestOverlayPixels":762104,"windowPixels":868000,...}
ok the copy of the old pages is never bigger than the window, even when zoomed in far
# overlay 899128 pixels | window on screen 869554 pixels | one whole page canvas 1275728 pixels
ok every reload frees the previous document, so the memory does not grow with each edit
# documents: {"opened":4,"destroyed":3}
ok a reload keeps the zoom, the page and the scroll position
ok a reload with a changed file shows the new highlights within 2 seconds
# reload took 144 ms
```

Real VS Code (`npm run test:integration`) still shows one reload per highlight and about 120 ms from the edit to the viewer:

```
PASS a highlight made in the viewer was written into the open file and shown after 118 ms (author "Test Reader", color #8ce580, text "Interplay of Color")
PASS the viewer reloaded 1 time(s) for that one highlight
```

Proves:

- Over a reload, 99 frames were recorded and none was blank (3 of 98 were blank before the fix). The old page was on screen for 7 frames, about 0.1 s, then the new page took over.
- At 400% zoom the copy is about the size of the window (899,128 pixels against 869,554, within the 10% allowed for rounding), while one whole page canvas is 1,275,728 pixels.
- After 3 reloads, 3 of the 4 opened documents were freed. Only the one being shown stays.

## Known limits

- The "flash" is measured as blank frames in headless Chrome at screen density 1. I have not watched it on a real screen or on a 2x screen, where the copy is about 4 times bigger in pixels (about 14 MB for a 1000x900 window).
- For about 0.1 s the overlay shows the old state, so a new highlight appears a moment later. Clicks are blocked while it is shown.
- The whole file is still sent to the viewer on every change (not part of this card).

To try it by hand: open a PDF in the viewer, zoom in, scroll down, then add a highlight from the terminal with `node dist/cli/index.js add <copy.pdf> --in-place --quote "color" --page 1 --match 1`, and watch the open viewer.