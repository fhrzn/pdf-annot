---
id: "pdfannot-phase-3-annotate-from-viewer-2026-12-09"
status: "done"
priority: "medium"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T00:00:00.000Z"
modified: "2026-12-09T05:59:28.924Z"
completedAt: "2026-12-09T05:59:28.924Z"
labels: ["phase-3", "vscode", "pdfjs"]
order: "a3"
---
# Phase 3: Annotate from the viewer (3 to 4 h)

Plan: `.agents/pdf-annotation-plan.md`.

- [x] Selection toolbar: highlight, or highlight + note

- [x] Sidebar listing all annotations; click to jump

- [x] Convert text-layer selection rects to PDF-space quads (flipped Y, page rotation, multi-column). Hardest part

- [x] Viewer sends the selected text; writer re-anchors with `page.search` if coordinates look wrong

- [x] Add several color variations of highlight

- [x] Add auto-highlight by selecting text (off by default)

- [x] Add undo/redo functionality. Add the toolbar to the webview toolbar as well

Done when: a highlight made in the viewer shows up in Preview.

Depends on: phase 2.

Decisions (agreed 2026-12-09):

- In-place writing is allowed: the viewer writes into the file it has open, and the CLI gets `add --in-place`. Writes only append, so the original bytes stay as a prefix.
- Your author name comes from the VS Code setting `pdfannot.author`. When empty, your computer username is used.

## Findings

What was built:

- `src/shared/`: `colors.ts` (5 colors: yellow, green, blue, pink, orange; `#rrggbb` also works), `geometry.ts` (turn the pieces of a selection into one rectangle per line, and a screen rectangle into a page quad), `messages.ts` (what the viewer and the host send each other), `annotationInfo.ts`.
- `src/core/annotationEdits.ts`: `addHighlightsFromSelection`, `removeHighlights`, `restoreHighlights`. Every edit takes the file lock, reads the file, saves only new bytes after the old ones, and replaces the file atomically (`writeFileAtomically.ts`: write a temp file, then rename).
- `src/core/`: highlights get an id in the standard `/NM` field, `list --json` now also returns `id`, `color` and `bounds`, and `add` has `--in-place` and `--color`.
- `src/extension/viewerSession.ts`: one per open viewer. It handles the messages, keeps the undo and redo history, sends the file and the annotation list to the viewer, and skips the reload that its own write would cause.
- `webview/`: `ui.ts` (toolbar, color swatches, auto-highlight checkbox, undo, redo, Annotations button), `selection.ts`, `selectionToolbar.ts` (the floating bar), `sidebar.ts`, `main.ts`.
- `package.json`: the `pdfannot.author` setting.

How it works:

- **Selection toolbar:** select text and a small bar appears under it with the 5 colors, `Highlight` and `Note...`. `Note...` opens a box with Save and Cancel. Escape or a click elsewhere closes the bar. Selections of 1 character are ignored.
- **Coordinates:** the viewer sends each selected line as a rectangle in page points. This avoids the flipped Y axis and the rotation maths, because the pdf.js page and `mupdf` already use the same page space (top left origin, rotation applied). A selection over several pages is sent as one part per page, over several lines as one rectangle per line, and pieces of a line with a wide gap (two columns) stay apart.
- **Re-anchoring:** the host reads the text under the received rectangles. If it is not the selected text, it searches the selected text on that page and uses the match nearest to the selection. If the text is not found (for example a word split by a hyphen), it trusts the received coordinates.
- **Colors:** pick one in the toolbar or in the selection bar. It is remembered while the viewer is open and is also what auto-highlight uses. Colors are stored in the PDF, so Preview and other readers show them.
- **Auto-highlight:** a checkbox in the toolbar, off by default. When on, releasing the mouse after selecting highlights at once, with the current color and no note.
- **Undo and redo:** buttons, plus Ctrl or Cmd + Z for undo and Ctrl or Cmd + Shift + Z or Ctrl + Y for redo (not while typing a note). They go through the highlights made in this viewer, one selection at a time. Highlights from the CLI, or from an earlier session, cannot be undone. Redo brings back the same id, note and color.
- **Sidebar:** the `Annotations` button shows a list (page, author, quoted text, note, color dot) of every annotation in the file, in reading order. Clicking one scrolls to it. The list is refreshed on every reload, so it also shows my highlights.

Bugs found by the tests while building:

- A browser selection rectangle (`DOMRect`) keeps its values as getters, so `{ ...rect }` gave an empty object and the page coordinates came out as `NaN`. Found by the first browser test, fixed, and covered by a unit test that uses a class with getters.
- Clicking a color swatch after selecting text closes the selection bar (a click outside it does that). So colors are chosen before the selection or inside the selection bar.

Things to know:

- **Preview:** I could not open the Preview app itself. I rendered the file with macOS Quick Look, which uses the same system PDF renderer, and read it with PyMuPDF. Please still open the file in Preview once (see Evidence, command 5).
- **Multi-column:** two columns on one line are kept apart in a unit test with made-up rectangles. The test paper has one column, so it was not tried on a real two-column page.
- **Large PDFs:** every highlight rewrites the whole file (temp file, then rename) and reloads the viewer. That is fast for this paper (about 100 to 150 ms) but would be slower for a PDF of tens of megabytes.
- Colors are stored by PDF as 32-bit numbers, so reading green back gives `#8ce580` where `#8ce680` was written. One unit of one channel, invisible.
- The CLI still defaults to blue for `claude` and yellow for other authors when no `--color` is given.
- While a write happens, a `<file>.pdf.lock` file exists for a moment next to the PDF. It is removed afterwards.
- `dist/` (including `dist/viewer-test-output/`) is generated and is not in `.gitignore` yet (git is yours).

## Evidence

Run from the project root (`/Users/affahrizain/projects/pdfannot`). Each command builds first.

**1. Unit tests** (`npm test`)

```
$ npm test
...
# tests 46
# pass 46
# fail 0
```

New in this card (22 of the 46): `geometry` (5 + 1), `colors` (5), `annotationEdits` (9), `cli` (2 for `--in-place` and `--color`). Highlights:

```
ok a highlight at the right place is added in place, with its author, color, note and id
ok a selection that is a little too wide is moved onto the exact text
ok when the text appears many times, the match nearest to the selection is used
ok when the text is not on the page, the coordinates from the viewer are trusted
ok on a rotated page the highlight still ends up on the selected text
ok a selection over two pages gives one highlight per page
ok a highlight can be removed and restored, and the earlier bytes of the file never change
ok add --in-place --color writes into the same file and keeps the earlier bytes
ok rectangles whose values are getters, like the ones from a browser, are merged correctly
```

Proves: the writer finds the right text even when the viewer's coordinates are a little off, ambiguous (214 matches of "color") or on a page rotated 90, 180 or 270 degrees. Edits only append, and undo keeps the earlier bytes.

**2. The viewer in headless Chrome** (`npm run test:viewer`)

```
$ npm run test:viewer
# zoom page-width: sent {"centerX":326.9,"centerY":70.65,"width":106.5,"height":16.5} expected {"centerX":325.87,"centerY":70.30,"width":108.8,"height":15.48}
# zoom 2:          sent {"centerX":327.6,"centerY":70.53,...}            expected {"centerX":325.87,"centerY":70.30,...}
# zoom 1.6:        sent {"centerX":327.0,"centerY":70.63,...}            expected {"centerX":325.87,"centerY":70.30,...}
ok a selection is sent with page coordinates that match the real text position, at different zooms
# text under the quads as sent by the viewer: "Interplay of Color"
ok the highlight made from a selection ends up on exactly the selected text once the host has saved it
ok the color chosen in the toolbar or in the selection toolbar is sent with the highlight
ok Highlight + note sends the typed note, and Cancel sends nothing
ok auto-highlight is off by default, and when on it highlights as soon as text is selected
# lines in the selection: 2 | text: "This study introduces the Culture-Color-Emotion-Tourism (CCET)model, a comprehensive framework that explores the interplay between color"
ok a selection that runs over several lines gives one rectangle per line
ok a selection over two pages is split into one part per page
# rotation 90:  sent {"centerX":595.4,"centerY":326.9,"width":16.7,"height":106.5} expected {"centerX":595.84,"centerY":325.87,"width":15.5,"height":108.8}
# rotation 180: sent {"centerX":112.4,"centerY":595.3,...}                        expected {"centerX":113.5,"centerY":595.84,...}
# rotation 270: sent {"centerX":70.7,"centerY":112.4,...}                         expected {"centerX":70.3,"centerY":113.5,...}
ok on rotated pages the sent coordinates match the real text position and the saved highlight is on the text
# sidebar rows: ["p.1 · Affandy Interplay of Color human note: key idea","p.1 · claude Tourist claude note: who is studied", ... ,"p.12 · claude color far away note"]
# scroll before 0 after { scrollTop: 16327, currentPage: 12 }
ok the sidebar lists the annotations and clicking one scrolls to it
ok undo and redo are buttons and keyboard shortcuts, and follow the history state sent by the host
ok the selection toolbar closes on Escape and when clicking elsewhere, and tiny selections are ignored
# saved highlights: [{"color":"#8ce580","note":"","text":"Interplay of Color"},{"color":"#ff99cc","note":"the model that is introduced",...},{"color":"#ffb259","note":"78% of respondents",...}]
# file for the Preview check: /Users/affahrizain/projects/pdfannot/dist/viewer-test-output/preview-check.pdf
ok highlights made by selecting text in the viewer are saved into a PDF that other readers can show (file for the Preview check)
ok pdf.js draws the highlights written by mupdf, in the color stored for each author
ok the note of a highlight shows up when hovering it
ok a reload keeps the zoom, the page and the scroll position
ok a reload with a changed file shows the new highlights within 2 seconds
# tests 16
# pass 16
# fail 0
```

Proves: the page coordinates the viewer computes are within about 1 to 2 points of `mupdf`'s own text position at three zoom levels and on three rotations. The selection bar, colors, note box, Cancel, auto-highlight, multi-line and two-page selections, sidebar jump (to page 12, scrolled 16,327 px), and undo and redo through the buttons and the keyboard all behave as described. The 5 older Phase 2 tests still pass. The last new test drives the viewer, saves the highlights through the host, and writes the file for the Preview check.

**3. Real VS Code** (`npm run test:integration`)

```
$ npm run test:integration
=== scenario: with-config ===
PASS a plain vscode.open of a .pdf opens the pdfannot viewer (tabs: ["pdfannot.viewer"])
PASS viewer loaded the PDF: 19 pages, 0 highlights
PASS a highlight added through the CLI appeared in the open viewer after 337 ms
PASS mupdf loads in the extension host: 19 pages, 16 annotations on page 1
PASS a highlight made in the viewer was written into the open file and shown after 153 ms (author "Test Reader", color #8ce580, text "Interplay of Color")
PASS the viewer reloaded 1 time(s) for that one highlight
PASS undo removed the highlight, and the earlier bytes of the file did not change
PASS redo brought the same highlight back (same id, note and color)
PASS add --in-place wrote into the open file and the viewer showed it after 356 ms (3 pink highlights)
PASS LaTeX Workshop still opens the same PDF (tabs: ["pdfannot.viewer","latex-workshop-pdf-hook"])
PASS the LaTeX Workshop command latex-workshop.view is still registered
=== scenario: without-config ===
PASS without the project setting, a plain vscode.open uses LaTeX Workshop (tabs: ["latex-workshop-pdf-hook"])
PASS the pdfannot viewer did not take over the PDF
all scenarios passed
```

Proves: the host really writes the viewer's highlight into the open file (author from the `pdfannot.author` setting, which the test sets to "Test Reader"), the viewer shows it 153 ms later with a single reload, undo and redo work through the real host, and `add --in-place` from a terminal appears in the open viewer within about 0.4 s. The viewer's message is sent into the host by the test, because a test cannot click inside a VS Code webview. The clicking itself is covered by command 2.

**4. A second reader sees the viewer-made highlights** (PyMuPDF, on the file written by command 2)

```
$ uv run --quiet --with pymupdf python -c "
import pymupdf
page = pymupdf.open('dist/viewer-test-output/preview-check.pdf')[0]
for a in page.annots():
    print(a.type[1], '|', a.info['title'], '|', a.info['content'] or '(no note)', '|', [round(c,2) for c in a.colors['stroke']], '|', repr(page.get_textbox(a.rect))[:70])
"
Highlight | Viewer Test | (no note) | [0.55, 0.9, 0.5] | ' Interplay of Color, '
Highlight | Viewer Test | the model that is introduced | [1.0, 0.6, 0.8] | ' Culture-Color-Emotion-Tourism \nthat explores the interplay betwee'
Highlight | Viewer Test | 78% of respondents | [1.0, 0.7, 0.35] | 'influences tourist perceptions and behaviors. Survey findings indicat'
```

(The text is a little wider because `get_textbox` cuts by rectangle.)

**5. The Preview check** (the card's "Done when")

```
$ qlmanage -t -s 1000 -o /tmp/pdfannot-ql dist/viewer-test-output/preview-check.pdf
* .../preview-check.pdf produced one thumbnail
```

Open `/tmp/pdfannot-ql/preview-check.pdf.png` (made with macOS Quick Look, the system PDF renderer): a green highlight on "Interplay of Color", a pink one on "Culture-Color-Emotion-Tourism", and an orange one over two lines of "Survey findings indicate that 78% of respondents acknowledged ...", all in the right places. To see it in Preview itself, run `open -a Preview dist/viewer-test-output/preview-check.pdf` (created by command 2).

**6. By hand** (the real mouse, in VS Code)

1. `npm run build`, then press F5 (Extension Development Host on this project).
2. Open `test/126014744.pdf`. Select a phrase with the mouse: the bar appears under it. Click a color, then `Highlight`. The highlight appears. Try `Note...`, then hover the highlight to see the note.
3. Tick `Auto-highlight`, select a phrase: it is highlighted at once. Press Cmd+Z to undo, Cmd+Shift+Z to redo.
4. Click `Annotations` to see the list, and click an entry to jump to it. Then reopen the file in Preview.
5. If you want your own author name, set `pdfannot.author` in VS Code settings. Do the manual test on a copy: it writes into the file.