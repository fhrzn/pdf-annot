---
id: "send-pdf-as-bytes-2026-12-09"
status: "review"
priority: "medium"
assignee: null
epic: null
dueDate: null
created: "2026-12-09T09:55:00.000Z"
modified: "2026-12-10T00:18:13.295Z"
completedAt: null
labels: []
order: "a2"
---
# send the PDF as raw bytes instead of base64

The `load` message carries the file as base64 text. That makes it about 33% bigger (26 MB becomes 35 MB) and costs an encode on the extension side and a decode in the viewer.

VS Code can send typed arrays (`Uint8Array` / `ArrayBuffer`) to a webview, so the file can be sent as it is.

This card is the fallback for "load the PDF by URL instead of sending it in a message". Do that card first. If pdf.js can read the file by URL, this card is not needed and can be closed. If the URL way does not work (for example no range requests, or a remote workspace problem), do this one.

## Plan

1. Change the `load` message to carry the bytes, not a string.
2. Remove `base64ToBytes` and its test when nothing else uses them.
3. Check that the integration tests and the dev page (which sends the same messages) still work.
4. Compare time and memory on the 26 MB PDF with the numbers from the other card.

## Done when

- The viewer opens a PDF without any base64 conversion.
- The measured time and memory on the 26 MB PDF are lower than before.
- All three test commands pass.

## Evidence

This card was the fallback for "load the PDF by URL instead of sending it in a message". The URL way works in a real VS Code webview (see the evidence on that card), so nothing was built for this card, and it can be closed. The plan steps are covered like this:

1. Change the `load` message to carry bytes: not done. The message carries a URL (`{ type: "load", url, sentAt }`), which is smaller than bytes.
2. Remove `base64ToBytes` and its test: done in the URL card.
3. Integration tests and dev page still work: all three test commands pass.
4. Compare time and memory on the 26 MB PDF: the numbers are on the URL card. The time to the first page was about 75 ms better, and the memory of the whole VS Code was not measurably lower.

### Commands

```
grep -rn base64 src
npm test
npm run test:viewer
npm run test:integration
```

### Output

```
$ grep -rn base64 src
(no output, exit code 1)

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

- No code in `src` converts the PDF to or from base64 any more, and the viewer still opens PDFs in the browser tests and in the real VS Code tests.
- Sending raw bytes would still copy the whole file through the message channel on every edit, so it is not an improvement over the URL.
