// Smaller files open so fast that a message would only flash
export const smallestFileWithProgressBytes = 5 * 1024 * 1024;

const bytesPerMegabyte = 1024 * 1024;

export function describeOpeningProgress(loadedBytes: number, totalBytes: number): string | undefined {
  if (totalBytes < smallestFileWithProgressBytes) {
    return undefined;
  }
  const megabytes = Math.round(totalBytes / bytesPerMegabyte);
  const percent = Math.min(100, Math.floor((loadedBytes / totalBytes) * 100));
  return `Opening ${megabytes} MB... ${percent}%`;
}
