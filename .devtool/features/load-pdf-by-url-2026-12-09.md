---
id: "load-pdf-by-url-2026-12-09"
status: "review"
priority: "high"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T09:55:00.000Z"
modified: "2026-12-10T00:18:14.939Z"
completedAt: null
labels: []
order: "a3"
---
# load the PDF by URL instead of sending it in a message

Large PDFs (over 10 MB) open slowly in the viewer. Today the extension reads the whole file, turns it into base64 text (a 26 MB file becomes 35 MB of text), sends it to the viewer in one message, and the viewer converts it back and hands all of it to pdf.js. After every edit the same thing happens again.

Measured on a 26 MB, 38-page paper (`heri-graphs.pdf`, host side only): read 4 ms, base64 encode 5 ms, decode in the viewer 33 ms, open with mupdf 4 ms, list annotations 101 ms. So the extension side is fast. The slow parts are most likely sending 35 MB through VS Code's message channel and pdf.js parsing and drawing, and both are repeated on every reload.

## Plan

1. Add timing marks first, so there are numbers to compare: message received, document parsed (`getDocument` resolved), first `pagerendered`. Record them for a small PDF and for the 26 MB one, before any change.
2. Give pdf.js a link to the file with `webview.asWebviewUri` and `getDocument({ url })`, so it reads the file itself and can fetch only the parts it needs (range requests).
3. Add the folder of the PDF to `localResourceRoots`, so files outside the workspace still open.
4. Add the file signature (`mtime:size`) to the URL, so pdf.js never shows a cached old copy after an edit.
5. Read the annotations on the extension side straight from the file path, and send only the annotations list. The `load` message with base64 goes away, or stays only as the fallback described below.
6. Measure again and compare.

## Open questions

- Does the VS Code webview file server answer range requests? If not, pdf.js downloads the whole file, which is still better than today, and the card "send the PDF as raw bytes" is the fallback.
- Does it also work in a remote workspace (SSH, WSL)?
- The dev page used by the viewer tests already loads a PDF from a URL (`?pdf=`), so part of this path is already tested.

## Done when

- A 26 MB PDF shows its first page clearly faster than before, with the before and after numbers on the card.
- Adding, deleting and recoloring a highlight no longer sends the whole file to the viewer.
- Memory use after opening the 26 MB PDF is lower than before. Measure it, do not guess.
- `npm test`, `npm run test:viewer` and `npm run test:integration` pass.

## Evidence

### What changed

- The `load` message now carries `url` (a `webview.asWebviewUri` address with `?mtime:size` as the file signature) and `sentAt`, not `base64`. pdf.js reads the file itself (`getDocument({ url })`).
- The folder of the PDF is added to `localResourceRoots`.
- The annotations list is read on the extension side with `openPdf(fsPath)`, so the file is no longer encoded or sent.
- `base64ToBytes` and its unit test are removed, nothing used them any more. This also makes the card "send the PDF as raw bytes" unnecessary.
- Timing marks were added first (`parsedMs`, `firstPageRenderedMs`, `highlightsCountedMs`, `messageDelayMs`, bytes read at parse, JS heap). The viewer reports them in a new `loadTimings` message, and also keeps them in `window.pdfannotTimings`.
- Found while testing: in a real VS Code webview, the pdf.js worker's own fetch of fonts and cmaps never answers. The KnowWhereGraph paper stopped inside `page.getAnnotations()` on page 1 and never showed its first page. The same bug exists on the old code (found with the base64 path). Fix: `useWorkerFetch: false` in `getDocument`, so the page fetches them for the worker.
- Found while testing: Chromium slows down a window that is hidden or behind other windows. That made the VS Code integration run time out at random and gave first-page times of 2 to 4 seconds. `runTests.ts` now starts the test VS Code with `--disable-renderer-backgrounding --disable-background-timer-throttling --disable-backgrounding-occluded-windows`.

### Answers to the open questions

- Range requests: the webview file server answers a `Range: bytes=0-99` request with `206` and a `Content-Range`, but it sends no `Accept-Ranges` header. pdf.js needs that header to use range requests, so it downloads the whole file (see "read at parse N of N bytes" below). That is still better than a 35 MB message.
- Remote workspace (SSH, WSL): not tested.

### Test files

- `src/tests/fixtures/The KnowWhereGraph ... .pdf`: 3.4 MB, 20 pages (the new fixture).
- A 26.7 MB copy made from it, to test the size in the card (heri-graphs.pdf is not in the repo). It has 23 MB of random bytes added that no page uses, so it is big to move and read, but costs about the same to open:

```
$ node scripts/makeLargePdf.mjs "src/tests/fixtures/The KnowWhereGraph  A Large‐Scale Geo‐Knowledge Graph for Interdisciplinary Knowledge.pdf" dist/viewer-test-output/large-26mb.pdf 23
wrote dist/viewer-test-output/large-26mb.pdf: 26.7 MB
```

### Commands

```
npm run build
node scripts/measureLoad.mjs 3 dist/viewer-test-output/large-26mb.pdf
PDFANNOT_LARGE_PDF=$PWD/dist/viewer-test-output/large-26mb.pdf npm run test:integration
npm run test:integration
npm test
npm run test:viewer
```

The "before" numbers come from a scratch copy of the same tree with only the old base64 message put back (the host reads and base64-encodes the file, the viewer decodes it and calls `getDocument({ data })`), with the same timing marks and the same `useWorkerFetch: false`, so the only difference is how the file reaches pdf.js. That copy is not in the repo, so the "before" numbers cannot be reproduced from this tree. Its `measureLoad.mjs` posts the base64 message instead of the URL message.

### Headless Chrome (`scripts/measureLoad.mjs`, median of 3 runs, each in a fresh browser)

The message goes from the page to itself here, so it costs nothing, and only the viewer side shows up.

Before (base64):
```
median of 3 runs, each run in a fresh browser
src/tests/fixtures/126014744-fixture.pdf (0.9 MB)
  first open message    1 ms | parsed   37 ms | first page   99 ms | highlights counted   88 ms | message + first page  100 ms | read at parse 971293 of 971293 bytes
  reload     message    1 ms | parsed   46 ms | first page   91 ms | highlights counted   81 ms | message + first page   92 ms | read at parse 971293 of 971293 bytes
  after both loads: main thread JS heap 5 MB | whole browser 854 MB
src/tests/fixtures/The KnowWhereGraph  A Large‐Scale Geo‐Knowledge Graph for Interdisciplinary Knowledge.pdf (3.4 MB)
  first open message    1 ms | parsed   49 ms | first page  192 ms | highlights counted  192 ms | message + first page  193 ms | read at parse 3598911 of 3598911 bytes
  reload     message    0 ms | parsed   46 ms | first page  175 ms | highlights counted  175 ms | message + first page  175 ms | read at parse 3598911 of 3598911 bytes
  after both loads: main thread JS heap 145 MB | whole browser 1092 MB
dist/viewer-test-output/large-26mb.pdf (26.7 MB)
  first open message    5 ms | parsed   78 ms | first page  222 ms | highlights counted  222 ms | message + first page  227 ms | read at parse 28043963 of 28043963 bytes
  reload     message    4 ms | parsed   77 ms | first page  200 ms | highlights counted  200 ms | message + first page  204 ms | read at parse 28043963 of 28043963 bytes
  after both loads: main thread JS heap 581 MB | whole browser 2159 MB
```

After (URL):
```
median of 3 runs, each run in a fresh browser
src/tests/fixtures/126014744-fixture.pdf (0.9 MB)
  first open message    0 ms | parsed   39 ms | first page   92 ms | highlights counted   92 ms | message + first page   92 ms | read at parse 971293 of 971293 bytes
  reload     message    0 ms | parsed   62 ms | first page  108 ms | highlights counted   97 ms | message + first page  108 ms | read at parse 971293 of 971293 bytes
  after both loads: main thread JS heap 5 MB | whole browser 815 MB
src/tests/fixtures/The KnowWhereGraph  A Large‐Scale Geo‐Knowledge Graph for Interdisciplinary Knowledge.pdf (3.4 MB)
  first open message    0 ms | parsed   49 ms | first page  188 ms | highlights counted  187 ms | message + first page  188 ms | read at parse 3598911 of 3598911 bytes
  reload     message    0 ms | parsed   75 ms | first page  204 ms | highlights counted  204 ms | message + first page  204 ms | read at parse 3598911 of 3598911 bytes
  after both loads: main thread JS heap 7 MB | whole browser 890 MB
dist/viewer-test-output/large-26mb.pdf (26.7 MB)
  first open message    0 ms | parsed   83 ms | first page  225 ms | highlights counted  225 ms | message + first page  225 ms | read at parse 28043963 of 28043963 bytes
  reload     message    0 ms | parsed  106 ms | first page  239 ms | highlights counted  239 ms | message + first page  239 ms | read at parse 28043963 of 28043963 bytes
  after both loads: main thread JS heap 9 MB | whole browser 947 MB
```

Caution on the memory numbers in this table: in the "before" run the test page itself builds the base64 text before posting it, which a real extension does on the host side. So the drop in "main thread JS heap" and "whole browser" is partly the test harness. Use the VS Code numbers below for memory.

### Real VS Code, 26.7 MB file (`PDFANNOT_LARGE_PDF=... npm run test:integration`, 3 runs each)

Before (base64):
```
run 1:
PASS large PDF (26.7 MB, 20 pages) opened: 374 ms from vscode.open to the first page, timings {"messageDelayMs":90,"parsedMs":68,"firstPageRenderedMs":210,"highlightsCountedMs":210,"bytesReadWhenParsed":28043963,"fileBytes":28043963,"jsHeapMegabytes":47}
PASS large PDF after adding a highlight: 429 ms from the edit to the first page, timings {"messageDelayMs":81,"parsedMs":68,"firstPageRenderedMs":201,"highlightsCountedMs":200,"bytesReadWhenParsed":28049753,"fileBytes":28049753,"jsHeapMegabytes":72}
PASS memory of VS Code before and after opening the large PDF and one edit: total 2300 -> 2675 MB (375) | other 915 -> 904 MB (-11) | renderers (windows and webviews) 1004 -> 1241 MB (237) | extension host 380 -> 530 MB (150)
run 2:
PASS large PDF (26.7 MB, 20 pages) opened: 374 ms from vscode.open to the first page, timings {"messageDelayMs":93,"parsedMs":68,"firstPageRenderedMs":214,"highlightsCountedMs":214,"bytesReadWhenParsed":28043963,"fileBytes":28043963,"jsHeapMegabytes":109}
PASS large PDF after adding a highlight: 470 ms from the edit to the first page, timings {"messageDelayMs":80,"parsedMs":71,"firstPageRenderedMs":211,"highlightsCountedMs":211,"bytesReadWhenParsed":28049752,"fileBytes":28049752,"jsHeapMegabytes":72}
PASS memory of VS Code before and after opening the large PDF and one edit: total 2415 -> 2874 MB (459) | other 944 -> 948 MB (4) | renderers (windows and webviews) 1081 -> 1375 MB (294) | extension host 390 -> 550 MB (160)
run 3:
PASS large PDF (26.7 MB, 20 pages) opened: 375 ms from vscode.open to the first page, timings {"messageDelayMs":92,"parsedMs":68,"firstPageRenderedMs":211,"highlightsCountedMs":211,"bytesReadWhenParsed":28043963,"fileBytes":28043963,"jsHeapMegabytes":47}
PASS large PDF after adding a highlight: 722 ms from the edit to the first page, timings {"messageDelayMs":93,"parsedMs":79,"firstPageRenderedMs":213,"highlightsCountedMs":213,"bytesReadWhenParsed":28049753,"fileBytes":28049753,"jsHeapMegabytes":72}
PASS memory of VS Code before and after opening the large PDF and one edit: total 2398 -> 1935 MB (-463) | other 933 -> 817 MB (-116) | renderers (windows and webviews) 1080 -> 811 MB (-269) | extension host 385 -> 308 MB (-77)
```

After (URL):
```
run 1:
PASS large PDF (26.7 MB, 20 pages) opened: 297 ms from vscode.open to the first page, timings {"messageDelayMs":1,"parsedMs":71,"firstPageRenderedMs":221,"highlightsCountedMs":221,"bytesReadWhenParsed":28043963,"fileBytes":28043963,"jsHeapMegabytes":6}
PASS large PDF after adding a highlight: 320 ms from the edit to the first page, timings {"messageDelayMs":0,"parsedMs":68,"firstPageRenderedMs":214,"highlightsCountedMs":214,"bytesReadWhenParsed":28049753,"fileBytes":28049753,"jsHeapMegabytes":19}
PASS memory of VS Code before and after opening the large PDF and one edit: total 2305 -> 2805 MB (500) | other 922 -> 955 MB (33) | renderers (windows and webviews) 1019 -> 1316 MB (297) | extension host 364 -> 534 MB (170)
run 2:
PASS large PDF (26.7 MB, 20 pages) opened: 303 ms from vscode.open to the first page, timings {"messageDelayMs":0,"parsedMs":66,"firstPageRenderedMs":236,"highlightsCountedMs":236,"bytesReadWhenParsed":28043963,"fileBytes":28043963,"jsHeapMegabytes":9}
PASS large PDF after adding a highlight: 380 ms from the edit to the first page, timings {"messageDelayMs":0,"parsedMs":98,"firstPageRenderedMs":256,"highlightsCountedMs":256,"bytesReadWhenParsed":28049753,"fileBytes":28049753,"jsHeapMegabytes":27}
PASS memory of VS Code before and after opening the large PDF and one edit: total 2342 -> 2856 MB (514) | other 904 -> 979 MB (75) | renderers (windows and webviews) 1074 -> 1343 MB (269) | extension host 364 -> 534 MB (170)
run 3:
PASS large PDF (26.7 MB, 20 pages) opened: 298 ms from vscode.open to the first page, timings {"messageDelayMs":0,"parsedMs":57,"firstPageRenderedMs":216,"highlightsCountedMs":216,"bytesReadWhenParsed":28043963,"fileBytes":28043963,"jsHeapMegabytes":8}
PASS large PDF after adding a highlight: 320 ms from the edit to the first page, timings {"messageDelayMs":1,"parsedMs":68,"firstPageRenderedMs":215,"highlightsCountedMs":215,"bytesReadWhenParsed":28049753,"fileBytes":28049753,"jsHeapMegabytes":23}
PASS memory of VS Code before and after opening the large PDF and one edit: total 2348 -> 2890 MB (542) | other 914 -> 979 MB (65) | renderers (windows and webviews) 1067 -> 1374 MB (307) | extension host 366 -> 537 MB (171)
```

### Real VS Code, 3.4 MB fixture (after, default `npm run test:integration`)

```
PASS large PDF (3.4 MB, 20 pages) opened: 249 ms from vscode.open to the first page, timings {"messageDelayMs":0,"parsedMs":34,"firstPageRenderedMs":183,"highlightsCountedMs":183,"bytesReadWhenParsed":3598911,"fileBytes":3598911,"jsHeapMegabytes":10}
PASS large PDF after adding a highlight: 290 ms from the edit to the first page, timings {"messageDelayMs":1,"parsedMs":37,"firstPageRenderedMs":180,"highlightsCountedMs":180,"bytesReadWhenParsed":3604722,"fileBytes":3604722,"jsHeapMegabytes":6}
PASS memory of VS Code before and after opening the large PDF and one edit: total 2384 -> 2491 MB (107) | other 981 -> 986 MB (5) | renderers (windows and webviews) 1035 -> 1093 MB (58) | extension host 367 -> 411 MB (44)
all scenarios passed
```

For comparison, the same lines from the three "before" runs with the 3.4 MB fixture (`baseline-integration-1..3`):
```
PASS large PDF (3.4 MB, 20 pages) opened: 254 ms from vscode.open to the first page, timings {"messageDelayMs":12,"parsedMs":35,"firstPageRenderedMs":177,"highlightsCountedMs":177,"bytesReadWhenParsed":3598911,"fileBytes":3598911,"jsHeapMegabytes":6}
PASS large PDF after adding a highlight: 291 ms from the edit to the first page, timings {"messageDelayMs":10,"parsedMs":35,"firstPageRenderedMs":179,"highlightsCountedMs":179,"bytesReadWhenParsed":3604722,"fileBytes":3604722,"jsHeapMegabytes":10}
PASS large PDF (3.4 MB, 20 pages) opened: 251 ms from vscode.open to the first page, timings {"messageDelayMs":10,"parsedMs":34,"firstPageRenderedMs":179,"highlightsCountedMs":179,"bytesReadWhenParsed":3598911,"fileBytes":3598911,"jsHeapMegabytes":9}
PASS large PDF after adding a highlight: 291 ms from the edit to the first page, timings {"messageDelayMs":10,"parsedMs":35,"firstPageRenderedMs":178,"highlightsCountedMs":178,"bytesReadWhenParsed":3604722,"fileBytes":3604722,"jsHeapMegabytes":18}
PASS large PDF (3.4 MB, 20 pages) opened: 257 ms from vscode.open to the first page, timings {"messageDelayMs":10,"parsedMs":35,"firstPageRenderedMs":181,"highlightsCountedMs":181,"bytesReadWhenParsed":3598911,"fileBytes":3598911,"jsHeapMegabytes":21}
PASS large PDF after adding a highlight: 300 ms from the edit to the first page, timings {"messageDelayMs":13,"parsedMs":36,"firstPageRenderedMs":180,"highlightsCountedMs":179,"bytesReadWhenParsed":3604722,"fileBytes":3604722,"jsHeapMegabytes":15}
```

### Tests

```
$ npm test
# tests 66
# pass 66
# fail 0

$ npm run test:viewer
# tests 35
# pass 35
# fail 0
```

`npm run test:integration` exits 0 and prints `all scenarios passed` (output above).

### What the output proves

- The `load` message is tiny now. On the 26.7 MB file `messageDelayMs` went from 90 to 93 ms to 0 to 1 ms, and the time from `vscode.open` to the first page went from 374 to 375 ms to 297 to 303 ms. After an edit it went from 429, 470 and 722 ms to 320, 380 and 320 ms (the 722 ms and 380 ms runs are slower than the rest of their group, so read this as roughly 100 ms better, not an exact figure). pdf.js parsing and drawing (about 70 ms and 210 ms) are the same before and after, as the card expected.
- On the 3.4 MB fixture the gain is small: the message took about 10 ms before, and `vscode.open` to the first page went from 251 to 257 ms to 249 ms.
- Adding, deleting and recoloring a highlight no longer sends the file: the integration test passes, and the `load` message holds only the URL.
- Memory in real VS Code is **not shown to be lower**. The JS heap of the webview page is lower (47, 109, 47 MB before; 6, 9, 8 MB after, read at the first page). The memory of the whole VS Code changed by +375, +459, -463 MB before and +500, +514, +542 MB after, which is within the noise of these runs (the negative run is VS Code freeing memory on its own). The extension host grew by 150 and 160 MB before (and shrank by 77 MB in the run where VS Code freed memory) and by about 170 MB after, because mupdf still reads the whole file. So this "done when" item is not met on the VS Code numbers, only on the webview JS heap.
- The new viewer test opens the paper whose name has spaces and a non-ASCII hyphen by URL and checks the timings.
