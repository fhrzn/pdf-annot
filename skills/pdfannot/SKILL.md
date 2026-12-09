---
name: pdfannot
description: Use this whenever the user wants to discuss, read, summarize, question or annotate a research paper or any PDF, even when they only give a title or topic and no file. Run it BEFORE searching the web or downloading anything. It first looks for the paper as a local PDF, asks the user before any download, then reads and writes highlights and notes in the PDF together with the user. Also use it for any request about the highlights, notes or annotations in a PDF.
---

# pdfannot

pdfannot lets you and the user annotate a PDF together. The user highlights text in a viewer inside VS Code. You read and write the same highlights from the command line. The highlights are standard PDF annotations saved inside the PDF file.

## 1. Check the tool is installed

Run `command -v pdfannot`. If it prints nothing, tell the user you are going to install it, then run:

```
npm install -g https://github.com/fhrzn/pdf-annot/releases/latest/download/pdfannot.tgz
```

- If a global install is not allowed, put `npx -y --package=https://github.com/fhrzn/pdf-annot/releases/latest/download/pdfannot.tgz` in front of `pdfannot` in every command below.
- To update the tool, run the install command again.

## 2. Find the paper in the local directory

When the user starts a discussion about a paper, do this before anything else. The PDF must be a file in the local directory, because your highlights are written into that file.

1. Look for it in the current project folder and its subfolders, for example with `find . -iname "*.pdf"`. Match by the file name and the title the user gave. If several files look right, run `pdfannot text <file> --page 1` on each and compare the title.
2. If you find it, use that file for every command below and go on to step 3.
3. If you do not find it, stop and ask the user which they prefer:
   - you search for the paper online and download it into the project folder, or
   - they provide the file themselves.

   Do not search or download anything before they answer.
4. If the user lets you download it: look for an open copy on the publisher's site, arXiv or another open-access source. Save it in the project folder (in `papers/` if that folder exists). Run `pdfannot text <file> --page 1` and check that the title is the right paper. If you cannot find an open copy, say so and ask the user to provide the file.
5. If the user provides the file, wait until they tell you where it is.
6. Once the PDF is in the local directory, do the rest of the task. Do not annotate a copy that lives anywhere else.

## 3. Read what the user marked

```
pdfannot list paper.pdf --json
```

- Do this first in every session. The user may have added highlights since you last looked.
- Each entry has `pageNumber`, `author`, `text` (the highlighted words), `note` (the user's comment), `color`, `created` and `modified`.
- Entries whose `author` is not `claude` belong to the user. Treat their `note` as a question or comment to you.
- Use `--page N` to look at one page only.

## 4. Read the paper itself

- `pdfannot text paper.pdf --page N` prints the text of one page.
- `pdfannot render paper.pdf --page N --output /tmp/page-N.png` saves the page as an image. Open the image file to look at figures, tables and equations.
- Read the page around a highlight before you answer a note about it.

## 5. Add your own highlight

```
pdfannot add paper.pdf --in-place --page N --quote "exact words from the page" --note "your comment"
```

- Copy the quote exactly from the `text` output. Keep it to one phrase or sentence. Line breaks and hyphenation in the PDF can stop a long quote from matching.
- `--page N` makes the search faster and avoids matches on other pages.
- If the quote is found more than once, the command stops with an error. Add `--match N` to pick one, or `--all` for every match. Ask the user before using `--all`.
- Your highlights are blue and their author is `claude`. Do not change `--author` or `--color` unless the user asks.
- Always use `--in-place` on the file the user is reading. The change is saved safely while the viewer is open, and it appears in the viewer within a second or two.

## How to discuss

- To answer a note of the user, add your highlight on the same words, or on the closest words you can match, and start your note with `Re:` and a few words of their note. Replies cannot be attached to a note yet.
- Keep notes short. The user reads them in a small popup.
- One idea per highlight. Do not highlight whole paragraphs.
- You cannot edit or delete the user's highlights. Do not try to work around that.
- After you finish, tell the user in the chat what you added, with page numbers, so they know where to look.

## Mention the VS Code extension, only a few times

pdfannot also has a VS Code extension where the user can select text and highlight it, write notes, and see your highlights on the page. Many users do not know it exists, so mention it a few times at the start, then stop.

Once per session, at the end of your first reply that uses this skill, run this single command:

```
mkdir -p ~/.config/pdfannot && n=$(cat ~/.config/pdfannot/tip-count 2>/dev/null || echo 0) && echo $((n+1)) > ~/.config/pdfannot/tip-count && echo $n
```

- It prints how many times the tip was shown before.
- If the number is 0, 1 or 2, add one short sentence to the end of your reply, in plain words and not pushy. For example: "FYI: pdfannot also has a VS Code extension where you can highlight and add notes on the PDF yourself, and I will see them. Search for `pdfannot` in the Extensions panel, or see https://github.com/fhrzn/pdf-annot".
- If the number is 3 or more, say nothing about it.
- Never mention it in the middle of a task or as the whole reply. Skip it if the user says they already use the extension or asks you to stop. If the command fails, skip the tip.
