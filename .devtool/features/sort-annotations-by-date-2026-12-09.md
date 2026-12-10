---
id: "sort-annotations-by-date-2026-12-09"
status: "review"
priority: "medium"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T10:05:00.000Z"
modified: "2026-12-10T00:18:08.891Z"
completedAt: null
labels: []
order: "a0"
---
# sort the annotations by date

The sidebar lists the annotations in reading order only (page, then position on the page). When Claude or the user adds several highlights, there is no quick way to see what is new.

Each annotation already has a `created` and a `modified` date, and the index file (`paper.pdf.annotations.json`) is already sorted newest change first. The sidebar can use the same dates.

## Plan

1. Add a sort control to the sidebar header with three choices: **Reading order** (today's behaviour, stays the default), **Newest first** and **Oldest first**.
2. Sort by the time of the last change: `modified`, or `created` when there is no `modified`. Annotations with no date at all (made by other tools) go to the end in both date orders.
3. Keep the choice while the viewer is open, including across reloads after an edit. Remembering it after the viewer is closed is optional.
4. Put the sorting rule in a small function in `src/shared`, with unit tests: all three orders, a missing date, and two annotations with the same time (keep reading order for ties).
5. Add a viewer test: choose "Newest first" and check the order of the rows.

## Open questions

- Sort by `modified` or by `created`? The plan above uses the last change, to match the index file. Say so if `created` is wanted.
- Should `pdfannot list` get a `--sort date` option too? It would help Claude see what is new. Not part of this card unless wanted.

## Done when

- The sidebar can show the annotations newest first, oldest first, or in reading order.
- The order stays when the list refreshes after adding, editing or deleting a highlight.
- New unit and viewer tests pass, together with all three test commands.

## Evidence

### What changed

- `src/shared/sortAnnotations.ts`: the sorting rule. `sortAnnotations(items, "reading" | "newest" | "oldest")` sorts by the last change (`modified`, or `created` when there is none). Annotations with no date go last in both date orders. Equal times keep reading order, because the list is put in reading order first and the sort keeps equal items where they are.
- The sidebar has a header with a select (`#sidebarSort`): Reading order (default), Newest first, Oldest first. The choice is a variable in the viewer, so it stays when the list is sent again after an edit. It is also saved in the webview state (`sortOrder`), so it is remembered when the viewer is reopened.
- Decision on the open question: sorted by `modified`, like the index file. `pdfannot list --sort` was not added.

### Commands

```
npm test
npm run test:viewer
npm run test:integration
```

### Output

New unit tests (`src/tests/unit/sortAnnotations.test.ts`), lines from `npm test`:
```
# Subtest: reading order sorts by page, then by position on the page
ok 65 - reading order sorts by page, then by position on the page
# Subtest: newest first uses the last change, which is the modified date when there is one
ok 66 - newest first uses the last change, which is the modified date when there is one
# Subtest: oldest first is the reverse order of the dates
ok 67 - oldest first is the reverse order of the dates
# Subtest: an annotation with no date goes to the end in both date orders
ok 68 - an annotation with no date goes to the end in both date orders
# Subtest: annotations with the same time stay in reading order, whatever order they came in
ok 69 - annotations with the same time stay in reading order, whatever order they came in
# Subtest: sorting does not change the list it is given
ok 70 - sorting does not change the list it is given
```

New viewer test (`src/tests/viewer/annotate.test.ts`), lines from `npm run test:viewer`. The four annotations are `item-0` to `item-3` in reading order. `item-1` was changed last, `item-2` has no date, and the other two have older dates:
```
# reading: ["item-0","item-1","item-2","item-3"]
# newest:  ["item-1","item-3","item-0","item-2"]
# oldest:  ["item-0","item-3","item-1","item-2"]
# Subtest: the sidebar can sort the annotations by date, and keeps the order when the list is sent again
ok 17 - the sidebar can sort the annotations by date, and keeps the order when the list is sent again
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

- Newest first puts the last-changed annotation first and the one with no date last. Oldest first reverses the dates and still puts the one with no date last.
- After the list is sent again (what happens after adding, editing or deleting a highlight) the order is the same.
- Not tested: remembering the choice after the viewer is closed (it is saved in the webview state, but no test reopens the viewer).
