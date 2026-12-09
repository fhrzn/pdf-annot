---
id: "pdfannot-project-setup-2026-12-09"
status: "done"
priority: "high"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T00:00:00.000Z"
modified: "2026-12-09T03:41:16.910Z"
completedAt: "2026-12-09T03:41:16.910Z"
labels: ["setup", "mupdf"]
order: "a0"
---
# Setup: npm, TypeScript, mupdf, spike check

Plan: `.agents/pdf-annotation-plan.md`. Git setup is done by the user, not Claude.

- [x] `npm init`, add TypeScript and `mupdf`

- [x] Run `node spikes/mupdf-roundtrip.mjs "<test pdf>"` to confirm the spike passes

- [x] Unverified 1: `page.search("Color")` using `mupdf`. Confirm whether the counting amount is correct.

- [x] Unverified 2: extract the text under an existing highlight (quads to text)

- [x] Unverified 3: per-page text extraction and page-to-PNG render in `mupdf`

- [x] Full round trip: highlight a phrase, save to `test/126014744-annot.pdf`, re-open the saved file, extract the text under the highlight

Test PDF: `/Users/affahrizain/projects/pdfannot/test/126014744.pdf` (19 pages, no annotations)

Done when: the spike passes and items 1 to 3 are answered.

## Findings

Setup: `package.json` (ESM), `mupdf` 1.28.6, `typescript`, `@types/node`. Scripts: `spikes/mupdf-roundtrip.mjs`, `spikes/verify-unknowns.mjs` and `spikes/save-and-reread.mjs`.

- Spike: passes on both test PDFs. Original bytes stay a prefix of the saved file (grew about 1.2 KB).
- Item 1: the count is correct. `mupdf` `page.search` is **case-sensitive**, PyMuPDF `search_for` is not. Page 1, "Color": `mupdf` 4 (`Color`) + 12 (`color`) = 16 = PyMuPDF 16. Each match is one quad here. Phase 1 must search both cases, or lower-case the page text and match on that.
- Item 2: works with `StructuredText.copy(left, right)`, but use the **vertical middle** of the quad for both points. Using the quad corners returned the whole line.
- Item 3: `page.toStructuredText().asText()` gives the page text. `page.toPixmap(Matrix.scale(2, 2), ColorSpace.DeviceRGB, false).asPNG()` gives a PNG (879 x 1333 at 2x for page 1).
- Full round trip: works. The saved file `test/126014744-annot.pdf` keeps the original 971,293 bytes as an identical prefix (SHA-1 matches) and re-opening it returns the highlight, author, note and the exact text `Interplay of Color`. PyMuPDF, a separate reader, also lists the highlight with author and note.
- Caveat: PyMuPDF's `get_textbox(annotation.rect)` returned `'e Interplay of Color, '` (slightly wider, because it cuts by rectangle). The annotation is correct; that is how that extraction method works.
- Path note: the PDF is in `test/`, not the project root as the earlier path said.

## Evidence

Run all commands from the project root (`/Users/affahrizain/projects/pdfannot`). No command changes the original PDF. Commands 2 to 5 write only to the OS temp folder (the PNG goes to `/tmp/page1.png`: open it to see the rendered page). Command 6 writes the annotated copy `test/126014744-annot.pdf`, and overwrites it if it exists.

**1. Install check**

```
$ npm ls --depth=0
pdfannot@1.0.0 /Users/affahrizain/projects/pdfannot
├── @types/node@26.6.11
├── mupdf@1.28.6
└── typescript@7.0.2
```

**2. Spike round trip** (add a highlight, incremental save, read back)

```
$ node spikes/mupdf-roundtrip.mjs test/126014744.pdf Color
pages: 19
existing annots: 0
search hits: 4
prefix preserved: true | grew 1232
read back: Highlight claude | note from claude | [ 342, 62, 384, 79 ]
```

Proves: the PDF opens, a highlight with a note and author `claude` is written, and the original bytes are untouched (`prefix preserved: true`).

**3. Items 1 to 3 on the test PDF**

```
$ node spikes/verify-unknowns.mjs test/126014744.pdf /tmp/page1.png Color
--- 1. search hit count ---
page 1 matches: 4
  quads in this match: 1
  quads in this match: 1
  quads in this match: 1
  quads in this match: 1
all pages matches: 64
--- 2. text under existing highlights ---
no annotations on page 1, added an unsaved test highlight
 | Color
--- 3. page text and PNG ---
page 1 text length: 3066
Chromatic Journeys: Exploring the Interplay of Color, 
...
png bytes: 254320 size: 879 x 1333
```

Proves: page text extraction works, the PNG renders, and the text under a highlight comes back as exactly `Color`.

**4. Item 1: why `mupdf` counted 4 and PyMuPDF counted 16** (case sensitivity)

```
$ uv run --quiet --with pymupdf python -c "
import pymupdf
doc = pymupdf.open('test/126014744.pdf')
print('PyMuPDF page 1 \"Color\":', len(doc[0].search_for('Color')))
"
PyMuPDF page 1 "Color": 16

$ node -e "
import('mupdf').then(async m => {
  const fs = await import('fs');
  const pdf = m.Document.openDocument(fs.readFileSync('test/126014744.pdf'), 'application/pdf').asPDF();
  const page = pdf.loadPage(0);
  console.log('mupdf page 1  Color:', page.search('Color').length, ' color:', page.search('color').length, ' COLOR:', page.search('COLOR').length);
})"
mupdf page 1  Color: 4  color: 12  COLOR: 0
```

Proves: 4 + 12 = 16, so the counts match once case is accounted for.

**5. Item 2 on a PDF with real highlights** (6 highlights by a human on page 1)

```
$ node spikes/verify-unknowns.mjs "/Users/affahrizain/projects/affandy-fahrizain/paper-bank/Text Geolocation Prediction via Self-Supervised Learning.pdf" /tmp/page1-old.png | sed -n '/--- 2/,/--- 3/p'
--- 2. text under existing highlights ---
Affandy Fahrizain | Text geolocation prediction aims to infer the geographic location of text with text semantics, serving as a fundamental task for various geographic applications.
Affandy Fahrizain | mainstream approach
Affandy Fahrizain | rely heavily on a large amount of labeled samples
Affandy Fahrizain | presents a method for text geolocation prediction without labeled samples
Affandy Fahrizain | Self-Supervised
Affandy Fahrizain | integrates spatial distance and hierarchical constraints
--- 3. page text and PNG ---
```

Proves: the text under each existing highlight is recovered exactly (compare with the highlighted spans on page 1 of that PDF).

**6. Full round trip: highlight, save, re-open, extract text** (writes `test/126014744-annot.pdf`)

```
$ node spikes/save-and-reread.mjs test/126014744.pdf test/126014744-annot.pdf "Interplay of Color"
saved: test/126014744-annot.pdf | 972533 bytes
original bytes kept as prefix: true
re-read: Highlight | claude | note from claude | "Interplay of Color"
text under highlight equals phrase: true
```

Proves: the highlight is saved into the file, the file re-opens, and the text under the re-read highlight is exactly the phrase. The script exits with an error if either check fails.

**7. Original bytes untouched, and `test/` contents**

```
$ head -c 971293 test/126014744-annot.pdf | shasum
154da8efafcc14250030c5d37c7333d93eee7fcc  -
$ shasum test/126014744.pdf
154da8efafcc14250030c5d37c7333d93eee7fcc  test/126014744.pdf

$ ls -la test
-rw-r--r--@ 1 affahrizain  staff  972533 Dec  9 12:29 126014744-annot.pdf
-rw-r--r--@ 1 affahrizain  staff  971293 Dec  7 21:42 126014744.pdf
```

Proves: the first 971,293 bytes of the annotated file are identical to the original (incremental save, +1,240 bytes), and the original is unchanged (still dated Dec 7).

**8. A second reader (PyMuPDF) sees the highlight**

```
$ uv run --quiet --with pymupdf python -c "
import pymupdf
page = pymupdf.open('test/126014744-annot.pdf')[0]
for a in page.annots():
    print(a.type[1], '|', a.info['title'], '|', a.info['content'], '|', repr(page.get_textbox(a.rect)))
"
Highlight | claude | note from claude | 'e Interplay of Color, '
```

Proves: another PDF library reads it as a standard `Highlight` with author `claude` and the note. The text is slightly wider only because `get_textbox` cuts by rectangle. For a visual check, open `test/126014744-annot.pdf` in Preview: a blue highlight is on the title of page 1.