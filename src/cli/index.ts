#!/usr/bin/env node
import { parseArgs } from "node:util";
import { runAdd, runIndex, runList, runRender, runText } from "./commands.js";
import type { CommandOptions } from "./commands.js";

const usage = `usage:
  pdfannot list   <pdf> [--page N] [--json]
  pdfannot add    <pdf> (--output <out.pdf> | --in-place) --quote "text" [--page N] [--note "..."] [--author name]
                [--color yellow|green|blue|pink|orange|#rrggbb] [--all | --match N]
  pdfannot index  <pdf>
  pdfannot text   <pdf> --page N
  pdfannot render <pdf> --page N --output <page.png> [--scale 2]

page numbers start at 1`;

function parseOptionalNumber(flagName: string, value: string | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) {
    throw new Error(`${flagName} must be a whole number of 1 or more, got "${value}"`);
  }
  return number;
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      page: { type: "string" },
      quote: { type: "string" },
      note: { type: "string", default: "" },
      author: { type: "string", default: "claude" },
      output: { type: "string" },
      "in-place": { type: "boolean", default: false },
      color: { type: "string" },
      json: { type: "boolean", default: false },
      all: { type: "boolean", default: false },
      match: { type: "string" },
      scale: { type: "string", default: "2" },
    },
  });

  const [command, pdfPath] = positionals;
  if (command === undefined || pdfPath === undefined) {
    console.log(usage);
    process.exit(1);
  }

  const options: CommandOptions = {
    pdfPath,
    pageNumber: parseOptionalNumber("--page", values.page),
    quote: values.quote,
    note: values.note,
    author: values.author,
    outputPath: values.output,
    inPlace: values["in-place"],
    color: values.color,
    asJson: values.json,
    highlightAll: values.all,
    matchNumber: parseOptionalNumber("--match", values.match),
    scale: Number(values.scale),
  };

  if (command === "list") {
    runList(options);
  } else if (command === "add") {
    await runAdd(options);
  } else if (command === "index") {
    runIndex(options);
  } else if (command === "text") {
    runText(options);
  } else if (command === "render") {
    runRender(options);
  } else {
    console.log(`unknown command "${command}"\n\n${usage}`);
    process.exit(1);
  }
}

main().catch((error: Error) => {
  console.error(`error: ${error.message}`);
  process.exit(1);
});
