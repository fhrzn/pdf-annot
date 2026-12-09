---
id: "annotation-metadata-2026-12-09"
status: "done"
priority: "medium"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T06:47:00.875Z"
modified: "2026-12-09T07:08:47.570Z"
completedAt: "2026-12-09T07:08:47.570Z"
labels: []
order: "a1V"
---
# annotation metadata

- [x] show the annotation timestamp

## Done

The date was already shown as a single date in the sidebar, but only for highlights that have one. Now it is explicit:

- The sidebar shows a second line under the author: `Added Dec 9, 2026, 3:52 PM`, or `Added ... · edited ...` when the note or the color was changed later.
- The popup shows the same line.
- Highlights saved before dates existed, or by another reader that did not write them, show `No date saved`.

If you meant something else by "show the annotation timestamp" (for example a sort order or a different format), tell me and I will change it.

## Evidence

Run from the project root (`/Users/affahrizain/projects/pdfannot`). Each command builds first.

```
$ npm test
# tests 68
# pass 68
# fail 0

$ npm run test:viewer
# tests 31
# pass 31
# fail 0

$ npm run test:integration
21 PASS lines, 0 failures
```

```
ok the sidebar and the popup show when a highlight was added, when it was edited, or that no date is saved
ok the sidebar shows when an annotation was added or last changed
# sidebar meta: p.1 · claude | times: Added Dec 9, 2026, 3:52 PM
# times in the sidebar: ["No date saved","No date saved","Added Dec 9, 2026, 3:52 PM","Added Dec 9, 2026, 3:52 PM · edited Jan 2, 2030, 7:00 PM","No date saved","No date saved"]
```

Proves: the three cases (added, added and edited, no date) are shown in the sidebar, and the popup shows "No date saved" for an undated highlight.

To try it by hand: open a PDF with highlights, open the Annotations list, then edit a note from the popup and look at the line under the author.