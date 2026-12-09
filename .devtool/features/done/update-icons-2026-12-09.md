---
id: "update-icons-2026-12-09"
status: "done"
priority: "medium"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T06:36:45.435Z"
modified: "2026-12-09T06:42:32.895Z"
completedAt: "2026-12-09T06:42:32.895Z"
labels: []
order: "a7"
---
# update icons

- [x] update icon for undo and redo toolbar using the common icon

- [x] update the delete icon for annotation item using trash instead of cross

- [x] update the "annotations" toolbar into note icon

## Done

- Undo and Redo in the toolbar are arrow icons (with tooltips "Undo" and "Redo").
- The "Annotations" button is a note icon, with the tooltip "Show or hide the list of annotations".
- Delete in the sidebar is a trash icon instead of the cross.
- The icons are drawn in the text color, so they follow the VS Code theme. They are Feather icons (MIT), written as small SVG shapes in `webview/icons.ts`.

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
ok the toolbar and the sidebar use icons for undo, redo, the annotation list and delete
```

Screenshot: `dist/viewer-test-output/icons.png` (written by the viewer test).

Proves: the four buttons show an icon, no text, and have a tooltip.

To try it by hand: open a PDF in the viewer and look at the toolbar and at the sidebar rows.