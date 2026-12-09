import fs from "node:fs";

// The new content is written next to the file and then renamed over it, so a reader never sees a half-written PDF
export function writeFileAtomically(filePath: string, bytes: Uint8Array): void {
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, bytes);
  fs.renameSync(temporaryPath, filePath);
}
