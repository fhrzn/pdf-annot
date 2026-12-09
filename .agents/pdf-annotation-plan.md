# pdfannot — PDF annotation tool for VS Code (shared with Claude)

Handoff written 2026-12-09 from a planning session in `affandy-fahrizain/paper-bank`. A fresh session has no memory of that conversation, so this file is the source of truth.

## Status (updated 2026-12-09)

| Card | State |
|---|---|
| Setup, Phase 1 (core + CLI), Phase 2 (viewer), Phase 3 (annotate from the viewer) | done |
| Add delete button, Annotations metadata | built, in review |
| Smoother render update, umbrella card | todo |
| Phase 4 (workflow and packaging) | backlog, not started |

Tasks live as kanban cards in `.devtool/features/`. Rules for working on them are in `CLAUDE.md`.

## Goal

Discuss academic papers with Claude and annotate **the original PDF file** together, inside VS Code.

- You highlight and comment in a VS Code viewer.
- Claude reads those annotations and adds its own, from the terminal.
- Both write **standard PDF annotation objects** into the original PDF, so any other reader (Preview, Acrobat, Skim, Okular) shows them.

## Decisions (agreed)

| Topic | Decision |
|---|---|
| Storage | In the original PDF as standard annotations (`/Subtype /Highlight`, `/QuadPoints`, `/Contents`, `/T` author, `/NM` id, creation and modification dates). The PDF is the only source of truth. |
| Index file | `paper.pdf.annotations.json` next to the PDF, newest change first, so AI tools do not have to parse the PDF. It is rebuilt from the PDF after every change and by `pdfannot index`, and is safe to delete. Added by the metadata card; this replaces the earlier "no sidecar file" rule. |
| Writer | **One writer**: a TypeScript module on [`mupdf`](https://www.npmjs.com/package/mupdf) (MuPDF compiled to WASM). The VS Code extension and the CLI both use it. |
| Renderer | pdf.js in a VS Code custom editor webview. It only renders and handles selection; it never saves. |
| Language | Node/TypeScript only. No Python. |
| Authors | Human highlights are authored by the user; Claude's use author `claude`. |
| v1 scope | Highlight + note only. Highlights can be edited (note) and deleted from the viewer. |
| Saves | Incremental only (original bytes stay as a prefix of the file). Written in place with an atomic file replace under a lock; the CLI uses `--in-place`. |
| Author | The setting `pdfannot.author`, default the OS username. Claude uses `claude`. |
| Colors | Stored in the PDF. Five named colors plus `#rrggbb`. Claude's default is blue, everyone else's yellow. |
| Coexistence | The viewer has priority `option`, so it does not replace LaTeX Workshop's PDF editor. A project-level `.vscode/settings.json` opens `*.pdf` in our viewer only in this project. |
| Undo | Kept in memory per open viewer tab. Covers added and deleted highlights, not note edits. |
| Concurrency rule | The user writes from the viewer; Claude writes only when asked. A file lock guards the writer anyway. |

Working name: repo and CLI are `pdfannot`. (An earlier working name, `pdfnote`, was dropped.)

## Why not copy Chrome

Chrome's PDF viewer bakes pen/ink into the page content stream as vector paths tagged `GOOG:INKIsInker`. It does not create `/Ink` annotation objects, so those marks cannot be listed or removed afterwards, and they break digital signatures. Source: <https://ndurner.substack.com/p/chromes-pdf-signatures-arent-digital> (single secondary source; Chrome's own help page does not document the format). Chrome's highlighter and text-box storage format is unconfirmed.

Acrobat, Preview, Skim and Okular store standard annotation objects in the PDF (per Zotero's docs and forum threads). Zotero keeps annotations in its own database and embeds them only on export, because dual storage caused conflicts and lost data. Lesson: keep one source of truth. Here it is the PDF.

## Verified so far (spikes on a copy; original never touched)

Test PDF: `/Users/affahrizain/projects/affandy-fahrizain/paper-bank/Text Geolocation Prediction via Self-Supervised Learning.pdf` (20 pages). It already contains 6 standard `/Highlight` annotations by "Affandy Fahrizain", with no note text, on page 1.

Both PyMuPDF (Python) and `mupdf` (npm) passed the same round trip:

- Read existing annotations: type, author, bounds.
- Find a quote on a page and get its quads.
- Create a `Highlight` with those quads, a note (`/Contents`) and author `claude`.
- Incremental save: the original bytes remain a prefix of the new file (+about 1.2 KB).
- Re-open and read everything back.

The runnable script is `scripts/spikes/mupdf-roundtrip.mjs` in this repo. Needs `npm i mupdf` first.

`mupdf` API calls used: `Document.openDocument(buf, "application/pdf").asPDF()`, `pdf.loadPage(n)`, `page.getAnnotations()`, `page.search(q)`, `page.createAnnotation("Highlight")`, `annot.setQuadPoints / setColor / setContents / setAuthor / update`, `pdf.saveToBuffer("incremental").asUint8Array()`, `annot.getType / getAuthor / getContents / getBounds`.

## Resolved since the first spikes

1. `page.search` is case-sensitive unless the `"ignore-case"` option is passed. Match counts agree with PyMuPDF once that is used.
2. The text under a highlight is read from the middle of the quad edges (`src/core/textUnderQuads.ts`).
3. Page text and page-to-PNG rendering work (`pdfannot text`, `pdfannot render`).
4. pdf.js draws highlights written by `mupdf`, and shows the note on hover.
5. `mupdf` loads in the extension host through a dynamic import. It is kept out of the esbuild bundle.
6. LaTeX Workshop and our viewer coexist (checked in a real VS Code by `npm run test:integration`).

## Still open

- AGPL licence of `mupdf`: fine for personal use, review before publishing.
- Two-column pages are only covered by a unit test with made-up rectangles. Check on a real two-column page.
- Every edit rewrites the whole file, which will be slower for very large PDFs.
- Edits made in another reader do not update the index file until the next edit or `pdfannot index`.
- Threaded replies (`/IRT`) are not verified.
- Last Preview check: open `dist/viewer-test-output/preview-check.pdf` in Preview by hand.

## Architecture

```
VS Code custom editor (TypeScript, pdf.js webview)
   select text / click a highlight / sidebar
   sends rectangles in page points + the text (or an id for edit and delete)
        │ message
        ▼
   extension host: re-anchors by text search, one write queue per open viewer
        │ calls
        ▼
   core writer (mupdf) ──► paper.pdf  (standard /Highlight, incremental save)
        ▲                      │       paper.pdf.annotations.json (copy for AI tools)
        │                      │ file watcher → viewer reloads, keeps page/scroll
   pdfannot CLI (Claude) ◄─────┘
```

The sidebar list is rebuilt from the PDF on every load. Color, auto-highlight and sidebar state live in the webview state.

Tests: `npm test` (Node unit tests), `npm run test:viewer` (headless Chrome), `npm run test:integration` (real VS Code).

Proposed layout:

```
pdfannot/
  .agents/pdf-annotation-plan.md
  scripts/build.mjs     esbuild bundles and asset copy
  scripts/spikes/       the first mupdf experiments (finished, kept as reference)
  src/core/             mupdf writer: list, add, edit, delete, find-quote, lock, index file
  src/cli/              pdfannot CLI (list, add, text, render, index)
  src/shared/           colors, geometry, hit test, message types
  src/extension/        VS Code host: custom editor provider, one session per viewer, watcher
  src/webview/          pdf.js viewer: toolbar, selection bar, sidebar, click popup
  src/tests/unit/       npm test
  src/tests/viewer/     npm run test:viewer
  src/tests/integration/ npm run test:integration
  src/tests/fixtures/   clean PDFs the tests copy; manual/ holds PDFs for opening by hand
```

## Phases

1. **Core + CLI (about 1.5 h).**
   - `list --json`: page, author, highlighted text, note.
   - `add --page --quote --note --author`: quote is found with `page.search`; handle zero matches and several matches (pick the n-th, or report ambiguity).
   - `text --page`: page text.
   - `render --page`: PNG, so Claude can see figures and equations.
   - File lock; incremental save only; tests on copies.
   - Done when: Claude annotates a copy of the test PDF and the 6 existing highlights come back with their text.
2. **Viewer (3–4 h).**
   - Custom read-only editor for `*.pdf`: pdf.js with text layer and annotation layer.
   - Reload on file change, preserving page and scroll.
   - Annotations by different authors show in different colors.
   - Done when: a highlight added through the CLI appears in the open viewer within 1–2 s.
3. **Annotate from the viewer (3–4 h).**
   - Select text, get a small toolbar: highlight, or highlight + note.
   - Sidebar listing all annotations; clicking one jumps to it.
   - Hardest part: converting the text-layer selection rectangles to PDF-space quads (flipped Y axis, page rotation, multi-column). Viewer also sends the selected text; the writer re-anchors with `page.search` if the coordinates look wrong.
   - Done when: a highlight made in the viewer shows up in Preview.
4. **Discussion workflow and packaging (about 2 h).**
   - "Copy reference" command that yields something like `paper.pdf p.3 "quote"` to paste into the chat.
   - Package as `.vsix`, install locally.
   - Investigate threaded replies (standard `/IRT` + `/RT /R`) so Claude's reply attaches to the user's annotation. Not promised; check `mupdf` support first.

Total: about 1.5 days of Claude working time. First usable version (view + Claude can annotate) after phase 2.

## Out of scope for v1

Freehand ink, shapes, forms, scanned PDFs (no text layer), search UI, multi-user, marketplace publishing.

## Risks

- Selection to PDF coordinate mapping (phase 3), mitigated by quote re-anchoring.
- `mupdf` WASM inside the extension host (phase 2); fallback is spawning the CLI.
- Repeated quotes or text broken across lines/hyphenation making `page.search` ambiguous or empty.
- Both sides writing at once: lock + append-only saves make corruption unlikely, and the viewer keeps no unsaved state.
- PDFs tracked in git grow with each annotation; `git checkout` reverts.

## Setup already confirmed on the user's machine

Node 22.14, npm 10.9, VS Code 1.145 (`code` on PATH), uv 0.7.3, git 2.50. Git setup is done by the user.

## Style

Carried over from the user's research repo: minimal comments, no docstrings, small focused modules.

## Next

Review the two cards in review, then phase 4 (copy-reference command, `.vsix` packaging, threaded replies, licence review).
