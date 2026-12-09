---
id: "pdfannot-phase-1-core-cli-2026-12-09"
status: "done"
priority: "high"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T00:00:00.000Z"
modified: "2026-12-09T03:43:05.563Z"
completedAt: "2026-12-09T03:43:05.563Z"
labels: ["phase-1", "cli", "mupdf"]
order: "a1"
---
# Phase 1: Core writer + CLI (about 1.5 h)

Plan: `.agents/pdf-annotation-plan.md`. Layout: `src/core/` (list, add, find-quote, lock) and `src/cli/`.

- [x] `list --json`: page, author, highlighted text, note

- [x] `add --page --quote --note --author`: quote found with `page.search`; handle zero matches and several matches (pick the n-th, or report ambiguity)

- [x] `text --page`: page text

- [x] `render --page`: PNG, so Claude can see figures and equations

- [x] File lock

- [x] Incremental save only (original bytes stay as a prefix)

- [x] Tests on copies of the PDF

Done when: Claude annotates a copy of the test PDF and the  highlights the word "color" come back with their text.

Decisions (agreed 2026-12-09):

- Scope: all pages of the test PDF, not only page 1.
- Search is case-insensitive: `color` also matches `Color`. The saved text keeps the original case.
- `add --all` highlights every match. Without `--all`, an ambiguous quote reports the match count and changes nothing.
- The CLI never edits the input file. `--output` sets where the annotated copy goes, for example `test/126014744-annot.pdf`.

Depends on: project setup card.

## Findings

What was built:

- `src/core/`: `openPdf` (open file, check page numbers), `findQuote` (case-insensitive search), `textUnderQuads` (text under a highlight), `listAnnotations`, `highlight` (create one highlight), `annotatePdf` (find, choose matches, save), `fileLock`, `pageContent` (page text and PNG), `types`.
- `src/cli/`: `index.ts` (reads the arguments, runs the command, prints errors) and `commands.ts` (`list`, `add`, `text`, `render`).
- `src/tests/`: 22 tests. Each one works on a copy of `test/126014744.pdf` in a temp folder.
- Config: `tsconfig.json`, `package.json` scripts `build` and `test`.

How it behaves:

- Page numbers start at 1. `--page` is optional for `list` and `add` (all pages when left out) and required for `text` and `render`.
- Case-insensitive search uses the `mupdf` search option `"ignore-case"`. It gives 16 matches on page 1 and 214 on all 19 pages, the same as PyMuPDF.
- `add` without `--all` or `--match` stops when there is more than one match. It reports the count and writes nothing. `--match N` picks the n-th match.
- `--output` is required for `add` and must be a different file than the input.
- The lock is a `<output>.lock` file created with the exclusive flag `"wx"`. A second writer retries every 100 ms and gives up after 5 s with a clear error. The lock file is removed even when the work fails.
- Default author is `claude` (blue highlight). Any other author gets a yellow highlight.
- Text under a highlight keeps the original case: the distinct texts are `Color`, `color` and `COLOR`.
- "color" is a plain text match, so it also matches inside `colors`, `colorful` and so on.
- The old test `"Interplay of Color"` has 11 matches over the whole document (1 on page 1), so it needs `--page 1` or `--match`. The tool refused to guess, which is the intended behavior.

Not in this card: `node dist/cli/index.js` needs `npm run build` first. `dist/` is generated and is not in `.gitignore` yet (git setup is yours).

## Evidence

Run from the project root (`/Users/affahrizain/projects/pdfannot`). Build first:

```
npm run build
```

Commands 1 to 7 write only `test/126014744-color-annot.pdf` (overwritten if present) and temp files. The original `test/126014744.pdf` is never modified.

**1. All tests pass**

```
$ npm test
...
# tests 22
# pass 22
# fail 0
```

Test names (each runs on a temp copy of the PDF): `--all` highlights all 214 matches and each reads back as color; original bytes kept as a prefix and input untouched; `--page` limits to that page; a single-match quote reads back exactly; ambiguous quote reports the count and writes nothing; `--match` picks the n-th and rejects a number that is too big; not-found quote writes nothing; refuses to overwrite the input; CLI `add` then `list --json`; CLI error exit codes; `text` and `render` through the CLI; lock exists during work and is removed after; lock removed when work throws; second writer waits; gives up with a clear error; 16 matches on page 1 in any case; 214 on all pages; page text; PNG signature and scale.

**2. Acceptance check: annotate a copy, highlight every "color", read it back**

```
$ node dist/cli/index.js add test/126014744.pdf --output test/126014744-color-annot.pdf --quote color
error: "color" matches 214 times. Use --all to highlight every match, or --match N (1 to 214) to pick one.
exit code: 1

$ ls test        (nothing was written by the failed command)
126014744-annot.pdf
126014744.pdf

$ node dist/cli/index.js add test/126014744.pdf --output test/126014744-color-annot.pdf --quote color --all --note "color term"
added 214 highlight(s), saved to test/126014744-color-annot.pdf
exit code: 0

$ node dist/cli/index.js list test/126014744-color-annot.pdf
p.1 Highlight by claude: "Color" | note: color term
p.1 Highlight by claude: "Color" | note: color term
p.1 Highlight by claude: "color" | note: color term
...
p.19 Highlight by claude: "Color" | note: color term
214 annotations

$ node dist/cli/index.js list test/126014744-color-annot.pdf --page 3 --json
[
  {
    "pageNumber": 3,
    "type": "Highlight",
    "author": "claude",
    "note": "color term",
    "text": "Color"
  },
  ...

$ node dist/cli/index.js list test/126014744-color-annot.pdf --json | node -e "...count and distinct texts..."
highlights: 214 | pages with highlights: 19 | distinct texts: ["COLOR","Color","color"]
```

Proves: all 214 matches on all 19 pages are highlighted, and every highlight comes back with its text and note. Texts are `color` in three letter cases, and nothing extra (no neighboring words).

**3. The original is untouched and the save is incremental**

```
$ shasum test/126014744.pdf; head -c 971293 test/126014744-color-annot.pdf | shasum
154da8efafcc14250030c5d37c7333d93eee7fcc  test/126014744.pdf
154da8efafcc14250030c5d37c7333d93eee7fcc  -

$ ls -la test
-rw-r--r--@ 1 affahrizain  staff   972533 Dec  9 12:38 126014744-annot.pdf
-rw-r--r--@ 1 affahrizain  staff  1123994 Dec  9 12:38 126014744-color-annot.pdf
-rw-r--r--@ 1 affahrizain  staff   971293 Dec  7 21:42 126014744.pdf
```

Proves: the first 971,293 bytes of the new file are identical to the original (same SHA-1), and the original is unchanged (still dated Dec 7). `126014744-annot.pdf` is the earlier single-highlight file from the Setup card.

**4. A second reader (PyMuPDF) sees the same highlights**

```
$ uv run --quiet --with pymupdf python -c "
import pymupdf
doc = pymupdf.open('test/126014744-color-annot.pdf')
highlights = [a for page in doc for a in page.annots() if a.type[1] == 'Highlight']
print('PyMuPDF highlights:', len(highlights), '| authors:', sorted({a.info['title'] for a in highlights}), '| notes:', sorted({a.info['content'] for a in highlights}))
"
PyMuPDF highlights: 214 | authors: ['claude'] | notes: ['color term']
```

Proves: another PDF library reads 214 standard highlights with author `claude`. Visual check: open `test/126014744-color-annot.pdf` in Preview, or run `render` (command 6) and open the PNG.

**5. Zero matches, several matches and the n-th match**

```
$ node dist/cli/index.js add test/126014744.pdf --output test/x.pdf --quote zzqqxx
error: "zzqqxx" was not found
exit code: 1

$ node dist/cli/index.js add test/126014744.pdf --output test/126014744.pdf --quote color --all
error: --output must be a different file than the input
exit code: 1

$ node dist/cli/index.js add test/126014744.pdf --output /tmp/one.pdf --quote color --match 2 --note "second match"
added 1 highlight(s), saved to /tmp/one.pdf
exit code: 0
$ node dist/cli/index.js list /tmp/one.pdf
p.1 Highlight by claude: "Color" | note: second match
1 annotations
```

Proves: zero matches fail with a clear message and write no file; the input can never be overwritten; `--match 2` adds exactly one highlight (the list shows 1 annotation, a `Color` on page 1) instead of all 214.

**6. Page text and PNG**

```
$ node dist/cli/index.js text test/126014744.pdf --page 1
Chromatic Journeys: Exploring the Interplay of Color, 

Emotion, and Culture in Shaping Tourist Experiences  
...

$ node dist/cli/index.js text test/126014744.pdf --page 99
error: page 99 does not exist, the document has 19 pages
exit code: 1

$ node dist/cli/index.js render test/126014744-color-annot.pdf --page 1 --output /tmp/page1-annot.png
saved /tmp/page1-annot.png (264270 bytes)
```

Proves: page text works, a bad page number gives a clear error, and the page renders to a PNG that includes the blue highlights. Open `/tmp/page1-annot.png` to see them: highlights on the title, the abstract and the keywords.

**7. File lock** (the four `fileLock` tests in command 1)

```
$ node --test dist/tests/fileLock.test.js
```

Proves: the `.lock` file exists while writing and is removed after (also after an error), a second writer waits until the lock is released, and it gives up with `is locked by another writer` when the lock stays. `ls test/*.lock` finds nothing after the runs above.