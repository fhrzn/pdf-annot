import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { withFileLock } from "../../core/fileLock.js";

function makeTargetPath(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pdfannot-lock-"));
  return path.join(directory, "paper.pdf");
}

test("the lock file exists while work runs and is removed afterwards", async () => {
  const targetPath = makeTargetPath();
  let lockExistedDuringWork = false;

  await withFileLock(targetPath, () => {
    lockExistedDuringWork = fs.existsSync(`${targetPath}.lock`);
  });

  assert.equal(lockExistedDuringWork, true);
  assert.equal(fs.existsSync(`${targetPath}.lock`), false);
});

test("the lock file is removed even when the work throws", async () => {
  const targetPath = makeTargetPath();

  await assert.rejects(
    withFileLock(targetPath, () => {
      throw new Error("work failed");
    }),
    /work failed/,
  );

  assert.equal(fs.existsSync(`${targetPath}.lock`), false);
});

test("a second writer waits until the first one releases the lock", async () => {
  const targetPath = makeTargetPath();
  fs.writeFileSync(`${targetPath}.lock`, "");
  setTimeout(() => fs.unlinkSync(`${targetPath}.lock`), 300);

  let secondWriterRan = false;
  await withFileLock(targetPath, () => {
    secondWriterRan = true;
  });

  assert.equal(secondWriterRan, true);
});

test("gives up with a clear error when the lock is never released", async () => {
  const targetPath = makeTargetPath();
  fs.writeFileSync(`${targetPath}.lock`, "");

  await assert.rejects(
    withFileLock(targetPath, () => {}, 300),
    /is locked by another writer/,
  );

  assert.equal(fs.existsSync(`${targetPath}.lock`), true);
});
