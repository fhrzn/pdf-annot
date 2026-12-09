---
id: "disable-highlight-note-2026-12-09"
status: "done"
priority: "medium"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T07:14:56.551Z"
modified: "2026-12-09T07:19:31.744Z"
completedAt: "2026-12-09T07:17:53.676Z"
labels: []
order: "a0"
---
# disable highlight note

on a highlight with note, please disable showing pop up note when hovering the highlight.

## Done

- Hovering a highlight that has a note no longer shows the pdf.js note popup. The note is still shown by our own popup when you click the highlight (author, date, color, editable note).
- The popup is hidden with one CSS rule in `webview/viewer.css`. The earlier rule that hid it only while our popup was open, and the class that switched it, are removed.
- This reverses the Phase 2 behaviour "hovering a highlight shows its note". The old hover test was replaced by one that checks the opposite.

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

The new test failed before the change and passes after:

```
# popups on screen while hovering: ["Affandyhuman note: key idea","Affandyhuman note: key idea"]
not ok - hovering a highlight that has a note shows no note popup

# popups on screen while hovering: []
ok - hovering a highlight that has a note shows no note popup
ok - clicking a highlight opens a popup with its note, and Save note sends the changed note
```

Proves: with the mouse over a highlight that has a note, no popup element is on screen, and clicking the highlight still opens our popup with the note.

To try it by hand: open a PDF with a highlight that has a note, hover it (nothing appears), then click it (our popup appears).

## Test files

While running the tests I found that `test/126014744.pdf` now holds two highlights by `affahrizain` (your manual tests in the viewer), so a test that expects a clean paper failed. Your file was not changed. The original was recovered from its earlier saves into `test/126014744-fixture.pdf` (0 highlights), and the tests now use it. The same was done earlier for `test/126014744-two-authors-fixture.pdf`. Use the other files in `test/` freely.

The viewer also wrote `.annotations.json` files next to your two test PDFs (`test/126014744.pdf.annotations.json`, `test/126014744-two-authors.pdf.annotations.json`). They are copies and are safe to delete.