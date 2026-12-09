---
id: "add-delete-button-2026-12-09"
status: "done"
priority: "medium"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T06:03:05.386Z"
modified: "2026-12-09T06:34:48.483Z"
completedAt: "2026-12-09T06:34:48.483Z"
labels: ["feature"]
order: "a5"
---
# Add delete button

The current webview already satisfying enough for highlight and add notes. however it lacks delete buttons. Hence, the subtasks are:

- [x] add delete button on each item under Annotations submenu

- [x] when click the existing highlight, fill in the consequent notes and add delete button on popup

## Done

- Sidebar: every highlight has a `×` button. It deletes only that highlight and does not scroll to it.
- Click a highlight in the page: a popup shows the author (and date), the note in an editable box, and **Save note**, **Delete**, **Close**. Escape or a click elsewhere closes it. pdf.js's own read-only note popup is hidden while ours is open, otherwise it covered ours.
- Delete goes into undo and redo (a delete can be undone). Changing a note is not in undo.
- Highlights made by other tools have no id. They are found by page and position instead, and get an id if a delete is undone.
- Only `Highlight` annotations can be deleted or edited from the viewer.

## Evidence

Run from the project root (`/Users/affahrizain/projects/pdfannot`). Each command builds first.

**1. Unit tests** (`npm test`)

```
$ npm test
# tests 59
# pass 59
# fail 0
```

**2. The viewer in headless Chrome** (`npm run test:viewer`)

```
$ npm run test:viewer
# tests 21
# pass 21
# fail 0
```

**3. Real VS Code** (`npm run test:integration`): 20 `PASS` lines, 0 failures.

Tests for this card:

```
ok clicking a highlight opens a popup with its note, and Save note sends the changed note
ok the Delete button in the popup sends a delete for that highlight
ok the popup closes on Escape, and clicking text that is not highlighted opens nothing
ok each highlight in the sidebar has a delete button that deletes only that highlight, without scrolling
ok a point inside any line of a highlight finds it
ok a point between the lines or outside finds nothing
ok when highlights overlap, the one added last wins
ok a highlight without an id is found by its page and position, and gets an id when restored
ok a position that matches no highlight removes nothing
ok updating the note of an id that is not in the file changes nothing
```

Real VS Code (`npm run test:integration`):

```
PASS delete removed the highlight from the file, the viewer list and the index file
PASS undo brought the deleted highlight back with the same id and creation date
PASS editing the note kept the creation date and moved the modification date to 2026-12-09T06:19:54.000Z
```

Screenshot of the popup: `dist/viewer-test-output/highlight-popup.png` (written by the viewer test).

Proves: delete works from the sidebar and from the popup, a clicked highlight is found at the right place, the note can be changed, and undo brings a deleted highlight back with the same id.

To try it by hand, on a copy of a PDF: open it in the viewer, click a highlight, change the note and press Save note, then click Delete, then press Undo.

Note: `test/126014744-two-authors.pdf` now holds the 8 highlights from your manual tests (it had 4 before). The tests use a new copy of the original 4-highlight version, `test/126014744-two-authors-fixture.pdf`. Your file was not changed. You can delete it.