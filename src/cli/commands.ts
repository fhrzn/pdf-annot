import fs from "node:fs";
import { addHighlights } from "../core/annotatePdf.js";
import { indexPathFor, writeAnnotationIndex } from "../core/annotationIndex.js";
import { listAnnotations } from "../core/listAnnotations.js";
import { openPdf } from "../core/openPdf.js";
import { getPageText, renderPagePng } from "../core/pageContent.js";

export type CommandOptions = {
  pdfPath: string;
  pageNumber?: number;
  quote?: string;
  note: string;
  author: string;
  outputPath?: string;
  inPlace: boolean;
  color?: string;
  asJson: boolean;
  highlightAll: boolean;
  matchNumber?: number;
  scale: number;
};

function requirePageNumber(options: CommandOptions): number {
  if (options.pageNumber === undefined) {
    throw new Error("--page is required for this command");
  }
  return options.pageNumber;
}

export function runList(options: CommandOptions): void {
  const { pdf } = openPdf(options.pdfPath);
  const annotationInfos = listAnnotations(pdf, options.pageNumber);

  if (options.asJson) {
    console.log(JSON.stringify(annotationInfos, null, 2));
    return;
  }

  for (const info of annotationInfos) {
    const noteSuffix = info.note === "" ? "" : ` | note: ${info.note}`;
    console.log(`p.${info.pageNumber} ${info.type} by ${info.author}: "${info.text}"${noteSuffix}`);
  }
  console.log(`${annotationInfos.length} annotations`);
}

export async function runAdd(options: CommandOptions): Promise<void> {
  if (options.quote === undefined) {
    throw new Error("--quote is required for add");
  }
  const addedCount = await addHighlights({
    inputPath: options.pdfPath,
    outputPath: options.outputPath,
    inPlace: options.inPlace,
    quote: options.quote,
    pageNumber: options.pageNumber,
    note: options.note,
    author: options.author,
    color: options.color,
    highlightAll: options.highlightAll,
    matchNumber: options.matchNumber,
  });
  console.log(`added ${addedCount} highlight(s), saved to ${options.inPlace ? options.pdfPath : options.outputPath}`);
}

export function runIndex(options: CommandOptions): void {
  writeAnnotationIndex(options.pdfPath, fs.readFileSync(options.pdfPath));
  console.log(`saved ${indexPathFor(options.pdfPath)}`);
}

export function runText(options: CommandOptions): void {
  const { pdf } = openPdf(options.pdfPath);
  console.log(getPageText(pdf, requirePageNumber(options)));
}

export function runRender(options: CommandOptions): void {
  if (options.outputPath === undefined) {
    throw new Error("--output is required for render, for example --output page.png");
  }
  const { pdf } = openPdf(options.pdfPath);
  const pngBytes = renderPagePng(pdf, requirePageNumber(options), options.scale);
  fs.writeFileSync(options.outputPath, pngBytes);
  console.log(`saved ${options.outputPath} (${pngBytes.length} bytes)`);
}
