---
id: "annotations-metadata-2026-12-09"
status: "done"
priority: "medium"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T06:06:07.690Z"
modified: "2026-12-09T06:34:47.036Z"
completedAt: "2026-12-09T06:34:47.036Z"
labels: []
order: "a4"
---
# Annotations metadata

the current Annotations submenu already shows all the highlights and notes as well perfectly. however, it will be better if we can add the timestamp when such annotation is added. this will be helpful particularly when working with claude, codex, or another AI companion, so it can sort the recent annotations easily, making it possible to read some parts only not the whole annotations

- [x] add timestamp when the highlights and notes being added or updated

- [x] store the annotations metadata into an additional file such as json. so the AI tools dont have to parse the whole pdf

## Done

- Every new highlight gets a creation date and a modification date, stored in the PDF in the standard fields. Other readers show them. Dates have a one-second precision.
- Changing a note keeps the creation date and moves the modification date.
- The sidebar and the popup show the author and the last change date. Highlights from older files without dates show no date.
- A JSON file `paper.pdf.annotations.json` is written next to the PDF after every change made by the viewer or by `pdfannot add`. It lists `id`, `page`, `type`, `author`, `color`, `text`, `note`, `created`, `modified`, newest change first, so an AI tool can read the top of the file instead of parsing the PDF.
- `pdfannot index <pdf>` rebuilds that file on demand, for example after a change made in another reader.
- The PDF stays the only source of truth. The JSON file is rebuilt from the PDF every time and is safe to delete. This is a change from the plan's "no sidecar file" decision, which this card asks for.
- Highlights added by `pdfannot add` now get an id too, so they can be deleted and edited from the viewer.
- `list --json` also shows `created`, `modified` and `quads`.
- The third subtask line is empty, so I did nothing for it.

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
ok a new highlight gets a creation and a modification date
ok changing the note keeps the creation date and moves the modification date
ok the annotation index file lists the newest annotations first and follows every edit
ok a highlight added by the command line also gets an id, dates and an index entry
ok index rebuilds the annotation index file from the PDF
ok the sidebar shows when an annotation was added or last changed
# sidebar meta: p.1 · claude · Dec 9, 2026, 3:19 PM
```

Real VS Code (`npm run test:integration`):

```
PASS a highlight made in the viewer has a creation date (2026-12-09T06:19:51.000Z) and a modification date (2026-12-09T06:19:51.000Z)
PASS editing the note kept the creation date and moved the modification date to 2026-12-09T06:19:54.000Z
PASS the file live.pdf.annotations.json lists 20 annotations, the edited one first
```

The file written by `pdfannot add` (`dist/viewer-test-output/with-dates.pdf.annotations.json`):

```
{
  "pdf": "with-dates.pdf",
  "updatedAt": "2026-12-09T06:19:47.819Z",
  "annotations": [
    {
      "id": "3d97b3bd-7bbc-4287-aaff-99350ddd0eb2",
      "page": 1,
      "type": "Highlight",
      "author": "claude",
      "color": "#66b2ff",
      "text": "Interplay of Color",
      "note": "dated",
      "created": "2026-12-09T06:19:47.000Z",
      "modified": "2026-12-09T06:19:47.000Z"
    }
  ]
}
```

Proves: dates are written and survive a reload, a note edit moves only the modification date, and the JSON file follows every change, with the newest first.

To try it by hand: `node dist/cli/index.js add <copy.pdf> --in-place --quote "color" --page 1 --match 1 --note "hi"`, then `cat <copy.pdf>.annotations.json`.