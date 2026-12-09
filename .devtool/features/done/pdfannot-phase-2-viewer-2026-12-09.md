---
id: "pdfannot-phase-2-viewer-2026-12-09"
status: "done"
priority: "medium"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T00:00:00.000Z"
modified: "2026-12-09T05:33:37.738Z"
completedAt: "2026-12-09T05:33:37.738Z"
labels: ["phase-2", "vscode", "pdfjs"]
order: "a2"
---
# Phase 2: Read-only viewer (3 to 4 h)

Plan: `.agents/pdf-annotation-plan.md`. Layout: `src/extension/` and `webview/`.

- [x] Custom read-only editor for `*.pdf`: pdf.js with text layer and annotation layer
- [x] Reload on file change, keeping page and scroll
- [x] Annotations by different authors in different colors
- [x] Check pdf.js draws highlights written by `mupdf` (needs appearance streams from `annot.update()`)
- [x] Check the note added with `add --note` is visible in the viewer on hover or click of its highlight. If pdf.js does not show it, add a small custom popup in the webview using the `list --json` data
- [x] Check `mupdf` (ESM + WASM) loads in the extension host. Fallback: spawn the CLI as a child process
- [x] Do not collide with LaTeX Workshop (`james-yu.latex-workshop`), which is already the default editor for every `*.pdf` (viewer type `latex-workshop-pdf-hook`). Register our viewer with priority `option` so it never takes over on its own
- [x] Project-level config: add `.vscode/settings.json` in this project with `"workbench.editorAssociations": { "*.pdf": "<our viewer type>" }`, so PDFs in this project open in our viewer. Other projects keep using LaTeX Workshop
- [x] Check both coexist: in this project a PDF opens in our viewer; outside it (or via Reopen Editor With > LaTeX Workshop) it still opens in LaTeX Workshop, and its "View LaTeX PDF" command still works

Done when: a highlight added through the CLI appears in the open viewer within 1 to 2 s.

Depends on: phase 1. First usable version (view + Claude can annotate) is here.

## Findings

What was built:

- `webview/` (`main.ts`, `viewer.css`, `index.html`): the pdf.js viewer page, with zoom buttons, a page indicator, and a reload that restores zoom, page and scroll position.
- `src/extension/` (`extension.ts`, `pdfViewerProvider.ts`): custom editor `pdfannot.viewer`. It watches the file, waits 200 ms after the last change, then sends the file to the webview.
- `src/shared/base64ToBytes.ts`: turns the file text sent by the host back into bytes.
- `package.json`: extension manifest (custom editor with priority `option`), scripts `build`, `test`, `test:viewer`, `test:integration`. `scripts/build.mjs` bundles with esbuild into `dist/`.
- `.vscode/settings.json` opens `*.pdf` in our viewer for this project. `.vscode/launch.json` starts an Extension Development Host with F5.
- Tests: `src/viewer-tests/` (headless Chrome), `src/integration/runTests.ts` and `src/extension/integration-tests/index.ts` (real VS Code).
- `test/126014744-two-authors.pdf`: page 1 has 1 highlight by `Affandy` (note "human note: key idea") and 3 by `claude` (note "claude note: who is studied").

How it behaves:

- pdf.js draws the `mupdf` highlights, because `annot.update()` writes the appearance. Colors are drawn **as stored in the PDF**: `claude` is blue and any other author is yellow, as Phase 1 writes them. The viewer does not recolor by author, so Preview and other readers show the same colors. If you want the viewer to choose colors by author name itself, that is a separate change.
- Hovering a highlight shows a popup with the author and the note ("Affandy" then "human note: key idea").
- Reload keeps zoom, page and scroll exactly (scrollTop 3000, page 3, scale 1.8 before and after).
- Speed: the webview needs about 125 to 135 ms to redraw after it receives the file. In real VS Code the whole path from the CLI finishing to the viewer showing the new highlights took about 306 to 308 ms.
- `mupdf` loads in the extension host with a normal `import("mupdf")` (kept outside the bundle because it ships a `.wasm` file). It opened the 19-page PDF and read 16 annotations.
- Coexistence: with the project setting, a normal open uses our viewer. Without it, a normal open uses LaTeX Workshop and our viewer stays closed. LaTeX Workshop can still open the same file next to ours.

Bug found during your manual check, now fixed: the host sent the file as a byte array and VS Code did not deliver it as one ("Invalid PDF binary data"). The file now travels as base64 text. A PDF of tens of megabytes would load slower this way.

Things to know:

- The test that checks LaTeX Workshop confirms that its command `latex-workshop.view` is still **registered**. It does not run that command, because it needs a LaTeX project.
- A watcher problem showed up in the test setup only: on macOS the temp folder sits behind a symlink (`/var` to `/private/var`), and VS Code missed file changes there. Tests use the real path. Your project is under `/Users/...`, which has no symlink.
- The CLI never writes over its input (agreed in Phase 1). So the viewer has to be open on the CLI's `--output` file. For annotating the paper you are reading directly, an in-place option would be needed. Not changed.
- `npm run test:integration` opens two VS Code windows for a few seconds each. It uses a temporary user data folder and a temporary extensions folder (with a copy of LaTeX Workshop), so your real VS Code settings and extensions are only read, never written.
- `dist/` is generated and is not in `.gitignore` yet (git is yours).

## Evidence

Run from the project root (`/Users/affahrizain/projects/pdfannot`). Each command builds first.

**1. Viewer in headless Chrome: colors, notes, reload** (`npm run test:viewer`)

```
$ npm run test:viewer
# plain PDF pixels: {"blue":0,"yellow":0}
# two-authors PDF pixels: {"blue":4163,"yellow":5765}
# screenshot: /var/folders/.../T/pdfannot-viewer-two-authors.png
ok 1 - pdf.js draws the highlights written by mupdf, in the color stored for each author
# popup text after hover: "Affandyhuman note: key idea"
ok 2 - the note of a highlight shows up when hovering it
# view before reload: {"scrollTop":3000,"page":3,"scale":"1.8"}
# view after reload:  {"scrollTop":3000,"page":3,"scale":"1.8"}
ok 3 - a reload keeps the zoom, the page and the scroll position
# reload took 125 ms
ok 4 - a reload with a changed file shows the new highlights within 2 seconds
# tests 4
# pass 4
# fail 0
```

Proves: the PDF without annotations has no highlight-colored pixels, and the two-author PDF shows blue (claude) and yellow (other author) highlights. Open the screenshot at the printed path to see it: yellow on "Interplay of Color", blue on "Tourist" and "tourist". The note popup text is shown. After a reload the view is identical. A changed file shows the new highlights in about 125 ms.

**2. Real VS Code: opening, live reload, `mupdf`, coexistence** (`npm run test:integration`)

```
$ npm run test:integration
=== scenario: with-config ===
PASS extension pdfannot activated
PASS a plain vscode.open of a .pdf opens the pdfannot viewer (tabs: ["pdfannot.viewer"])
PASS viewer loaded the PDF: 19 pages, 0 highlights
PASS a highlight added through the CLI appeared in the open viewer after 308 ms
PASS mupdf loads in the extension host: 19 pages, 16 annotations on page 1
PASS LaTeX Workshop still opens the same PDF (tabs: ["pdfannot.viewer","latex-workshop-pdf-hook"])
PASS the LaTeX Workshop command latex-workshop.view is still registered
=== scenario: without-config ===
PASS extension pdfannot activated
PASS without the project setting, a plain vscode.open uses LaTeX Workshop (tabs: ["latex-workshop-pdf-hook"])
PASS the pdfannot viewer did not take over the PDF
all scenarios passed
```

Proves the "Done when": the test opens a PDF in the viewer, runs the real CLI (`add ... --output <the open file> --quote color --page 1 --all`), and the viewer reports 16 highlights 308 ms later (limit 2000 ms). It also proves the project-level setting, the `option` priority and the coexistence items.

**3. Earlier tests still pass** (`npm test`)

```
$ npm test
# tests 24
# pass 24
# fail 0
```

(22 from Phase 1 plus 2 for `base64ToBytes`.)

**4. By hand** (what you already did)

1. `npm run build`
2. Press F5 in VS Code (starts the Extension Development Host on this project)
3. Open `test/126014744-two-authors.pdf`: it opens in the pdfannot viewer, with yellow and blue highlights, and hovering a highlight shows its note. Do not write to this file, the viewer test uses it.
4. For the live reload: run `cp test/126014744.pdf test/live-demo.pdf`, open `test/live-demo.pdf` in the viewer, scroll down a little, then in a terminal run `node dist/cli/index.js add test/126014744.pdf --output test/live-demo.pdf --quote color --page 1 --all`. The open viewer redraws within a second, with 16 new highlights on page 1, and keeps your place. Delete `test/live-demo.pdf` afterwards.