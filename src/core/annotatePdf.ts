import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { defaultColorNameForAuthor, parseColor } from "../shared/colors.js";
import { writeAnnotationIndex } from "./annotationIndex.js";
import { withFileLock } from "./fileLock.js";
import { findQuote } from "./findQuote.js";
import { addHighlight } from "./highlight.js";
import { loadPageByNumber, openPdf } from "./openPdf.js";
import type { QuoteMatch } from "./types.js";
import { writeFileAtomically } from "./writeFileAtomically.js";

export type AddHighlightsOptions = {
  inputPath: string;
  outputPath?: string;
  inPlace?: boolean;
  quote: string;
  pageNumber?: number;
  note: string;
  author: string;
  color?: string;
  highlightAll: boolean;
  matchNumber?: number;
};

function chooseMatches(matches: QuoteMatch[], options: AddHighlightsOptions): QuoteMatch[] {
  if (options.highlightAll) {
    return matches;
  }

  if (options.matchNumber !== undefined) {
    const chosenMatch = matches[options.matchNumber - 1];
    if (chosenMatch === undefined) {
      throw new Error(`--match ${options.matchNumber} is out of range, found ${matches.length} matches`);
    }
    return [chosenMatch];
  }

  if (matches.length > 1) {
    throw new Error(
      `"${options.quote}" matches ${matches.length} times. Use --all to highlight every match, or --match N (1 to ${matches.length}) to pick one.`,
    );
  }
  return matches;
}

function decideOutputPath(options: AddHighlightsOptions): string {
  if (options.inPlace) {
    if (options.outputPath !== undefined) {
      throw new Error("use either --in-place or --output, not both");
    }
    return options.inputPath;
  }

  if (options.outputPath === undefined) {
    throw new Error("--output is required for add, or use --in-place to add to the input file itself");
  }
  if (path.resolve(options.inputPath) === path.resolve(options.outputPath)) {
    throw new Error("--output must be a different file than the input, use --in-place to change the input");
  }
  return options.outputPath;
}

export async function addHighlights(options: AddHighlightsOptions): Promise<number> {
  const outputPath = decideOutputPath(options);
  const color = parseColor(options.color ?? defaultColorNameForAuthor(options.author));

  let addedCount = 0;
  await withFileLock(outputPath, () => {
    const { pdf } = openPdf(options.inputPath);
    const matches = findQuote(pdf, options.quote, options.pageNumber);
    if (matches.length === 0) {
      throw new Error(`"${options.quote}" was not found`);
    }

    const chosenMatches = chooseMatches(matches, options);
    const now = new Date();
    for (const match of chosenMatches) {
      const page = loadPageByNumber(pdf, match.pageNumber);
      const id = randomUUID();
      addHighlight(pdf, page, { quads: match.quads, color, note: options.note, author: options.author, id, createdAt: now, modifiedAt: now });
    }

    const savedBytes = pdf.saveToBuffer("incremental").asUint8Array();
    if (options.inPlace) {
      writeFileAtomically(outputPath, savedBytes);
    } else {
      fs.writeFileSync(outputPath, savedBytes);
    }
    writeAnnotationIndex(outputPath, savedBytes);
    addedCount = chosenMatches.length;
  });
  return addedCount;
}
