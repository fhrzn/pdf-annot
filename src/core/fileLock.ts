import fs from "node:fs";

const waitBetweenTriesMs = 100;

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function withFileLock(filePath: string, work: () => void, giveUpAfterMs = 5000): Promise<void> {
  const lockPath = `${filePath}.lock`;
  const startedAt = Date.now();

  let lockFileDescriptor: number | undefined;
  while (lockFileDescriptor === undefined) {
    try {
      // "wx" creates the file and fails if it already exists, so only one writer gets in
      lockFileDescriptor = fs.openSync(lockPath, "wx");
    } catch (error) {
      const lockAlreadyExists = (error as NodeJS.ErrnoException).code === "EEXIST";
      if (!lockAlreadyExists) {
        throw error;
      }
      if (Date.now() - startedAt > giveUpAfterMs) {
        throw new Error(`${filePath} is locked by another writer (${lockPath}). Delete the lock file if no writer is running.`);
      }
      await sleep(waitBetweenTriesMs);
    }
  }

  try {
    work();
  } finally {
    fs.closeSync(lockFileDescriptor);
    fs.unlinkSync(lockPath);
  }
}
