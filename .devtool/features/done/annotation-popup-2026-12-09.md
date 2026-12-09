---
id: "annotation-popup-2026-12-09"
status: "done"
priority: "medium"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T06:39:40.989Z"
modified: "2026-12-09T06:42:30.280Z"
completedAt: "2026-12-09T06:42:30.280Z"
labels: []
order: "a6"
---
# annotation popup

when the existing annotation being clicked, the pop up window must present the color selection as well to allow the user update highlight color

- [x] allow the user to update highlight color

- [x] make the pop up window on existing annotation show highlight color options

- [x] update the mouse cursor into hand-select rather when hovering to any existing highlight (currently only work on the highlight with note)

## Done

- Clicking an existing highlight opens the popup with the five color circles. The current color has a white ring.
- Clicking another color changes the highlight color in the PDF. The note and the creation date stay, the modification date moves. If you typed a note and did not press Save note yet, it is saved together with the color.
- Clicking the color that is already set does nothing.
- The mouse is a hand over every highlight, with or without a note. Elsewhere on the text it stays the text cursor.

## Evidence

Run from the project root (`/Users/affahrizain/projects/pdfannot`). Each command builds first.

```
$ npm test
# tests 62
# pass 62
# fail 0

$ npm run test:viewer
# tests 25
# pass 25
# fail 0

$ npm run test:integration
21 PASS lines, 0 failures
```

```
ok the popup of an existing highlight shows the color options with the current color marked, and a click on another color sends it
ok clicking the color that is already set sends nothing
ok the mouse shows a hand over every highlight, with or without a note, and not over other text
ok changing the color keeps the note and the creation date and moves the modification date
ok an unknown color is rejected when changing the color, and nothing is written
ok the name of a color is found from the hex value read back from a PDF, and unknown colors have no name
# cursor | highlight with note: pointer | highlight without note: pointer | unmarked text: text
PASS changing the color to orange (#ffb259) kept the note and the creation date and moved the modification date to 2026-12-09T06:42:02.000Z
```

Screenshot: `dist/viewer-test-output/highlight-popup-colors.png` (written by the viewer test).

Proves: the popup offers the colors, the choice is written into the PDF through the real extension, and a highlight without a note also gets the hand cursor.

To try it by hand, on a copy of a PDF: click a highlight, click another color, then look at the highlight in the page and in the sidebar dot.