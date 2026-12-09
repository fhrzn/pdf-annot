---
id: "pdfannot-vscode-pdf-annotation-tool-2026-12-09"
status: "todo"
priority: "high"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T00:00:00.000Z"
modified: "2026-12-09T00:00:00.000Z"
completedAt: null
labels: ["feature", "pdf", "vscode", "mupdf"]
order: "a2"
---
# pdfannot: PDF annotation tool for VS Code (shared with Claude)

Plan: `.agents/pdf-annotation-plan.md` (source of truth).

Discuss academic papers with Claude and annotate the original PDF together inside VS Code. You highlight and comment in a viewer. Claude reads and adds annotations from the terminal. Both write standard PDF annotation objects, so Preview, Acrobat, Skim and Okular show them.

## Decisions

- Storage: standard `/Highlight` annotations in the original PDF. No sidecar file.
- One writer: TypeScript module on `mupdf` (WASM), used by both the extension and the CLI.
- Renderer: pdf.js in a VS Code custom editor webview. Render and select only, never save.
- Node/TypeScript only. Authors: user's name for human, `claude` for Claude.
- v1: highlight + note only. Incremental saves only. File lock on the writer.

## Cards

Git setup is done by the user. Work is split into separate cards:

1. Setup: npm, TypeScript, mupdf, spike check
2. Phase 1: Core writer + CLI
3. Phase 2: Read-only viewer
4. Phase 3: Annotate from the viewer
5. Phase 4: Discussion workflow and packaging

## Risks

- Selection to PDF coordinate mapping (phase 3)
- `mupdf` WASM inside the extension host (fallback: spawn the CLI)
- Ambiguous or empty `page.search` for repeated or hyphenated quotes
- `mupdf` is AGPL: fine for personal use, flag before publishing

## Out of scope for v1

Freehand ink, shapes, forms, scanned PDFs, search UI, multi-user, marketplace publishing.