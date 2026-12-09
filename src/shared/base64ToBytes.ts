export function base64ToBytes(base64: string): Uint8Array {
  const binaryText = atob(base64);
  const bytes = new Uint8Array(binaryText.length);
  for (let index = 0; index < binaryText.length; index++) {
    bytes[index] = binaryText.charCodeAt(index);
  }
  return bytes;
}
