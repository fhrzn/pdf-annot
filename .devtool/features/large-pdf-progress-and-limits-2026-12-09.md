---
id: "large-pdf-progress-and-limits-2026-12-09"
status: "review"
priority: "medium"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T09:55:00.000Z"
modified: "2026-12-10T00:18:11.733Z"
completedAt: null
labels: []
order: "a1"
---
# show progress for large PDFs and cap the page image size

Two small changes that help on large files and on low-end devices. They do not make parsing faster. They make the wait clearer and the memory use smaller.

## Plan

1. Show a message while a large PDF opens, for example "Opening 26 MB..." with a percentage from the loading task's `onProgress`. Show it only when the file is large (the limit, for example 5 MB, is to be decided), so small PDFs do not flash it.
2. Find out what pdf.js uses by default for the largest size of a page image (`maxCanvasPixels`), and what that costs in memory at high zoom. At 400% zoom one page canvas was about 1.3 million pixels in the earlier reload test, so measure on a real large page before choosing a number.
3. Set a lower limit if it keeps text sharp at normal zoom levels. Pick the number from measurements, and write down what looks different at the highest zoom.
4. Check that the reload overlay and the zoom tests still pass.

## Done when

- Opening a 26 MB PDF shows progress, and a small PDF shows none.
- The measured memory at the highest zoom is lower, with before and after numbers on the card.
- All three test commands pass.

## Evidence

### What changed

- Progress: while pdf.js reads the file, a message like `Opening 27 MB... 40%` is shown in the toolbar for files of 5 MB or more (`src/shared/openingProgress.ts`), and removed when the first page is drawn (or the load fails). Smaller files show nothing. The size comes from the `Content-Length` of the file, which the VS Code webview server sends (the timings in the other card show `fileBytes` equal to the real size).
- Page image limit: `maxCanvasPixels` is set to `2 ** 23` (8.4 million pixels). pdf.js uses `2 ** 25` (33.5 million) by default, and also limits an image to about 3 times the size of the screen (`capCanvasAreaFactor` 200).
- Test support: the viewer test server now sends `Content-Length`, and can send a file in slow pieces (`?slow`). `makePaddedPdf` in `src/tests/testHelpers.ts` makes the 26.7 MB test file, and `scripts/makeLargePdf.mjs` uses it. The dev page reads `?maxCanvasPixels=` so limits can be compared (the real viewer in VS Code ignores it).

### Commands

```
npm run build
node scripts/measureCanvas.mjs
npm test
npm run test:viewer
npm run test:integration
```

### Memory and sharpness at high zoom (`scripts/measureCanvas.mjs`)

Page 3 of the KnowWhereGraph paper in a 1200 x 900 window, on an emulated screen of 1512 x 982 (a 14 inch MacBook). "limit 33554432" is the pdf.js default, "limit 8388608" is the new value. Each line is a fresh browser. "drawn" is the total size of all page images pdf.js has on screen. "sharpness" is the pixels drawn per screen pixel in the sharpest image on the page, so 1.00 means as sharp as the screen:

```
page 3 of the KnowWhereGraph paper, window 1200 x 900 on a screen of 1512 x 982
sharpness = pixels drawn per screen pixel of the sharpest image on the page (1.00 or more is as sharp as the screen)

screen scale 1, zoom 100%
  limit  33554432 px | images 4 | drawn   4.2 MP | sharpness 1.46 | whole browser 892 MB
  limit  16777216 px | images 4 | drawn   4.2 MP | sharpness 1.46 | whole browser 888 MB
  limit   8388608 px | images 4 | drawn   4.2 MP | sharpness 1.46 | whole browser 891 MB
  limit   4194304 px | images 4 | drawn   4.2 MP | sharpness 1.46 | whole browser 886 MB

screen scale 1, zoom 200%
  limit  33554432 px | images 4 | drawn  11.7 MP | sharpness 1.00 | whole browser 946 MB
  limit  16777216 px | images 4 | drawn  11.7 MP | sharpness 1.00 | whole browser 940 MB
  limit   8388608 px | images 4 | drawn  11.7 MP | sharpness 1.00 | whole browser 946 MB
  limit   4194304 px | images 4 | drawn  11.7 MP | sharpness 1.00 | whole browser 958 MB

screen scale 1, zoom 400%
  limit  33554432 px | images 5 | drawn   7.6 MP | sharpness 1.00 | whole browser 903 MB
  limit  16777216 px | images 5 | drawn   7.6 MP | sharpness 1.00 | whole browser 900 MB
  limit   8388608 px | images 5 | drawn   7.6 MP | sharpness 1.00 | whole browser 903 MB
  limit   4194304 px | images 5 | drawn   7.3 MP | sharpness 1.00 | whole browser 904 MB

screen scale 2, zoom 100%
  limit  33554432 px | images 4 | drawn  17.0 MP | sharpness 1.46 | whole browser 1012 MB
  limit  16777216 px | images 4 | drawn  17.0 MP | sharpness 1.46 | whole browser 1012 MB
  limit   8388608 px | images 4 | drawn  17.0 MP | sharpness 1.46 | whole browser 1011 MB
  limit   4194304 px | images 4 | drawn  11.0 MP | sharpness 1.00 | whole browser 937 MB

screen scale 2, zoom 200%
  limit  33554432 px | images 4 | drawn  46.8 MP | sharpness 1.00 | whole browser 1269 MB
  limit  16777216 px | images 4 | drawn  46.8 MP | sharpness 1.00 | whole browser 1258 MB
  limit   8388608 px | images 5 | drawn  19.4 MP | sharpness 1.00 | whole browser 1035 MB
  limit   4194304 px | images 5 | drawn   8.4 MP | sharpness 1.00 | whole browser 936 MB

screen scale 2, zoom 400%
  limit  33554432 px | images 5 | drawn  30.2 MP | sharpness 1.00 | whole browser 1099 MB
  limit  16777216 px | images 5 | drawn  29.0 MP | sharpness 1.00 | whole browser 1089 MB
  limit   8388608 px | images 5 | drawn  19.4 MP | sharpness 1.00 | whole browser 1032 MB
  limit   4194304 px | images 5 | drawn   8.4 MP | sharpness 1.00 | whole browser 937 MB
```

### Progress tests

```
$ npm test (lines)
# Subtest: a large file shows its size in megabytes and the percentage read
ok 59 - a large file shows its size in megabytes and the percentage read
# Subtest: a small file shows no message
ok 60 - a small file shows no message
# Subtest: a file of exactly the limit shows a message
ok 61 - a file of exactly the limit shows a message
# Subtest: an unknown size shows no message, and the percentage never goes over 100
ok 62 - an unknown size shows no message, and the percentage never goes over 100

$ npm run test:viewer (lines)
# 26 MB file: 380 messages, first "Opening 27 MB... 0%", last "Opening 27 MB... 100%"
# Subtest: a large file shows how far it is opened, and a small file shows no message
ok 31 - a large file shows how far it is opened, and a small file shows no message
```

Totals of the final run of all three commands:
```
$ npm test
# tests 76
# pass 76
# fail 0
$ npm run test:viewer
# tests 37
# pass 37
# fail 0
$ npm run test:integration
all scenarios passed
```

### What the output proves

- A 26.7 MB file shows 380 messages from `Opening 27 MB... 0%` to `Opening 27 MB... 100%` while it is sent slowly, the percentage never goes down, the message is gone when the first page is shown, and a small PDF shows none. This is a browser test with a slow server. I did not watch it in a real VS Code window.
- On a retina screen at 200% zoom the pages drawn went from 46.8 to 19.4 million pixels, and the memory of the whole browser from 1269 MB to 1035 MB (about 230 MB). At 400% it went from 30.2 to 19.4 million pixels and from 1099 MB to 1032 MB. At 100% zoom nothing changes (17.0 million pixels either way), and on a normal screen (scale 1) nothing changes either.
- Sharpness never goes below 1.00 for any zoom level or screen scale with the new limit (it is 1.46 at 100%, where pdf.js draws more pixels than the screen has), so the sharpest image is still as sharp as the screen.
- A lower limit (`2 ** 22`) already reduces the images at 100% zoom on a retina screen (17.0 to 11.0 million pixels), so it was not chosen. With `2 ** 23` a whole page stays at full detail up to about 150% zoom on a retina screen.
- What looks different: I compared screenshots of 400% zoom on a retina screen (limit 33554432 and 8388608, after the zoom and after 4 seconds). With the new limit the edges of the letters are a little softer, text is still easy to read. The screenshots were looked at by hand and are not saved in the repo.
- The reload overlay and zoom tests are part of `npm run test:viewer`, and all pass.
- These memory numbers come from headless Chrome. I did not measure the page images in a real VS Code window.
