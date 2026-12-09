# pdfannot

Annotate academic PDFs together with Claude, inside VS Code.

You highlight text and write notes in a viewer. Claude reads your annotations and adds its own through a command line tool. Both write standard PDF highlights into the original PDF, so any other PDF reader shows them too.

## Setup

Needs Node.js 22 or newer and VS Code.

1. Run `npm install`
2. Run `npm run build`
3. Open this folder in VS Code and press `F5` (launch configuration "Run pdfannot extension"). A second VS Code window opens with the extension loaded.

## Open a PDF in the viewer

- In this project every `*.pdf` already opens in the viewer, because `.vscode/settings.json` sets it.
- In any other folder: right-click a PDF, choose **Open With...**, then **pdfannot**. The viewer has low priority on purpose, so it does not replace another PDF extension such as LaTeX Workshop.

## Use the viewer

| You want to | Do this |
|---|---|
| Highlight text | Select the text, then click a color in the small bar that appears, or click **Highlight** |
| Highlight with a note | Select the text, then click **Note...**, type, then **Save** |
| Highlight as soon as you select | Tick **Auto-highlight** in the top toolbar. The color picker next to it sets the color |
| Change color, edit a note, or delete | Click the highlight. A popup opens with color swatches, the note, **Save note**, **Delete** and **Close** |
| See all annotations | Click the note icon in the toolbar. Click an entry to jump to it, or the trash icon to delete it |
| Undo or redo | The arrow icons, or `Cmd/Ctrl+Z` and `Cmd/Ctrl+Y` (or `Cmd/Ctrl+Shift+Z`) |
| Zoom | The zoom list, or `Cmd/Ctrl` with the scroll wheel (a trackpad pinch works too) |
| Change page | The arrow icons, the left and right arrow keys, or type a number in the page box |

Good to know:

- The author saved with your highlights is the `pdfannot.author` setting. When it is empty, your computer username is used.
- Every entry shows when it was added and when it was last edited.
- The note of a highlight shows only when you click it, not when you hover.
- Highlights made by other tools show up too. Only highlights can be edited or deleted here.
- When the file changes on disk, for example because Claude added a highlight, the viewer reloads and keeps your page and zoom.

## Let Claude annotate

Claude works on the same PDF through a skill and a command line tool, `pdfannot`.

### Install the skill

Claude Code, as a plugin (recommended). Run these two lines inside Claude Code:

```
/plugin marketplace add fhrzn/pdf-annot
/plugin install pdfannot@pdfannot
```

Or copy the skill by hand:

```
git clone https://github.com/fhrzn/pdf-annot.git
cp -r pdf-annot/skills/pdfannot ~/.claude/skills/pdfannot
```

Use `.claude/skills/pdfannot` inside a project instead of `~/.claude/skills/pdfannot` to install it for that project only. Other AI tools that read the same `SKILL.md` format can use the same folder. Check your tool's documentation for where it looks.

What to expect:

- You need Node.js. The first time, the skill installs the command line tool for you with `npm install -g`, and Claude asks you before it runs.
- Ask Claude about a paper, for example "let's discuss <paper title>". It looks for the PDF in your project folder. If it cannot find it, it asks whether to download it or whether you want to provide the file. The PDF has to be a local file, because the highlights are saved into it.
- Claude reads your highlights and notes, and adds its own in blue with a short note. Open the PDF in the viewer to see them next to yours.
- To update the skill, use the `/plugin` menu in Claude Code. To update the tool, run the install command below again.

### The command line tool

The skill installs it for you. To install it yourself:

```
npm install -g https://github.com/fhrzn/pdf-annot/releases/latest/download/pdfannot.tgz
```

Then run `pdfannot <command> <pdf> [options]`. From the source code, run `node dist/cli/index.js <command> <pdf> [options]` instead.

Page numbers start at 1.

| Command | What it does |
|---|---|
| `list <pdf> [--page N] [--json]` | Lists annotations. `--json` gives pageNumber, author, color, text, note, created and modified |
| `text <pdf> --page N` | Prints the text of a page |
| `render <pdf> --page N --output page.png [--scale 2]` | Saves a page as a PNG, so Claude can see figures and equations |
| `add <pdf> --in-place --quote "text" [options]` | Highlights a quote |
| `index <pdf>` | Rebuilds the annotation index file |

Options for `add`:

- `--in-place` changes the PDF itself. `--output out.pdf` writes a copy instead. Use one of them.
- `--page N` searches only that page.
- `--note "..."` adds a note to the highlight.
- `--author name` sets the author. The default is `claude`.
- `--color yellow|green|blue|pink|orange|#rrggbb`. The default is blue for `claude` and yellow for anyone else.
- When the quote matches more than once, `add` stops with an error. Add `--all` to highlight every match, or `--match N` to pick one.

Examples:

```
pdfannot list paper.pdf --json
pdfannot text paper.pdf --page 3
pdfannot add paper.pdf --in-place --page 3 --quote "self-supervised learning" --note "Key claim, check the baseline"
```

A typical session: you highlight what matters, then ask Claude to run `list --json` and `text`, read your notes, and add its own highlights and replies with `add --in-place`. They appear in your open viewer within a second or two.

## Where the data lives

- Annotations are standard `/Highlight` entries inside the PDF. The only source of truth is the PDF.
- Saves are incremental, so the original file bytes stay untouched at the start of the file. Writes are atomic and use a lock file, so the viewer and the CLI do not overwrite each other.
- Next to each PDF, `paper.pdf.annotations.json` is a readable copy of the annotations, newest change first. It is rebuilt after every edit. Never edit it by hand, and do not commit it.

## Development and contributing

### Commands

| Command | What it runs |
|---|---|
| `npm run build` | Type checks everything and bundles into `dist/` |
| `npm test` | Unit tests in Node |
| `npm run test:viewer` | Viewer tests in headless Chrome |
| `npm run test:integration` | Tests inside a real VS Code. Needs VS Code at `/Applications/Visual Studio Code.app`, or set `VSCODE_PATH` |
| `npm run package` | Builds the code and creates both files below |
| `npm run package:vsix` | Creates `dist/pdfannot-<version>.vsix`, the VS Code extension |
| `npm run package:cli` | Creates `dist/pdfannot-<version>.tgz`, the command line tool, and a copy named `dist/pdfannot.tgz` |
| `npm run test:package` | Builds the `.vsix`, unpacks it, and runs the integration tests on the unpacked files |

The integration tests also need the LaTeX Workshop extension installed in VS Code.

### Folders

```
src/core/       PDF reading and writing with mupdf
src/cli/        the command line tool
src/shared/     code used by the CLI, the extension and the viewer
src/extension/  VS Code side: custom editor, one session per open PDF
src/webview/    the viewer page (pdf.js)
src/tests/      unit, viewer and integration tests, plus fixtures
scripts/        build script and the first experiments
```

Tests use the clean PDFs in `src/tests/fixtures/`. Do not open those in the viewer, because the viewer saves highlights into the file. Use `src/tests/fixtures/manual/` for trying things by hand.

Plan and decisions: `.agents/pdf-annotation-plan.md`.

### Make a release build

Every upload to the Marketplace needs a higher version than the last one. Pick how big the change is, from the project folder:

| Command | Version change | Use it for |
|---|---|---|
| `npm run release:patch` | 0.1.1 → 0.1.2 | small fixes |
| `npm run release:minor` | 0.1.2 → 0.2.0 | new features |
| `npm run release:major` | 0.2.0 → 1.0.0 | breaking changes |

Each one raises the version in `package.json` and `package-lock.json` (without touching git), then runs `npm run package`. That builds the code and creates two files in `dist/`:

- `pdfannot-<version>.vsix`, the extension, marked as a pre-release to keep the Preview badge
- `pdfannot-<version>.tgz`, the command line tool, plus a copy named `pdfannot.tgz`. It holds only the files the CLI needs. The list is in `.npmignore`, and `npm pack --dry-run` shows what would go in.

For an exact number, run `npm version 0.3.0 --no-git-tag-version` and then `npm run package`. Running `npm run package` alone builds again with the current version, so it is safe to repeat.

Then either upload the file at https://marketplace.visualstudio.com/manage (**New extension → Visual Studio Code**, or **Update** on an existing one), or publish it from the terminal with `npx vsce publish --packagePath dist/pdfannot-<version>.vsix`.

To check the command line tool from the `.tgz` without installing it, run `npx -y --package=./dist/pdfannot.tgz pdfannot list paper.pdf` in a folder with a PDF.

Before you publish, run `npm run test:package`. It packs the extension, unpacks it, and runs the integration tests on the unpacked files, so it fails when a file the extension needs is missing from the package.

### Contributing

1. Fork the repo and make a branch.
2. Keep each change small, and add a test with it.
3. Run `npm test` and `npm run test:viewer` before you open a pull request. Run `npm run test:integration` too when you change the VS Code side.
4. Open the pull request with a short description of what changed and why.

Found a bug or have an idea? Open an issue at https://github.com/fhrzn/pdf-annot/issues.

pdfannot is licensed under AGPL-3.0-or-later, so contributions are under the same licence. Third-party code is listed in `THIRD_PARTY_NOTICES.md`.
