import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const contentTypes: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".pdf": "application/pdf",
  ".wasm": "application/wasm",
};

export type StaticServer = {
  port: number;
  close: () => Promise<void>;
};

// A file is sent in pieces of one megabyte, a short time apart, like a slow connection, so a viewer can show how far it is
function sendInSlowPieces(filePath: string, response: http.ServerResponse): void {
  const bytes = fs.readFileSync(filePath);
  const pieceSize = 1024 * 1024;
  let sentBytes = 0;

  function sendNextPiece(): void {
    response.write(bytes.subarray(sentBytes, sentBytes + pieceSize));
    sentBytes += pieceSize;
    if (sentBytes >= bytes.length) {
      response.end();
    } else {
      setTimeout(sendNextPiece, 20);
    }
  }
  sendNextPiece();
}

export async function startStaticServer(rootFolder: string): Promise<StaticServer> {
  const root = path.resolve(rootFolder);

  const server = http.createServer((request, response) => {
    const requestUrl = new URL(request.url ?? "/", "http://localhost");
    const requestedPath = decodeURIComponent(requestUrl.pathname);
    const filePath = path.join(root, requestedPath);
    const staysInsideRoot = filePath.startsWith(root);

    if (!staysInsideRoot || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      response.writeHead(404);
      response.end("not found");
      return;
    }

    const contentType = contentTypes[path.extname(filePath)] ?? "application/octet-stream";
    // Without the length, pdf.js cannot tell how big the file is, and so cannot report how far it has read
    response.writeHead(200, { "Content-Type": contentType, "Content-Length": fs.statSync(filePath).size });
    if (requestUrl.searchParams.has("slow")) {
      sendInSlowPieces(filePath, response);
    } else {
      fs.createReadStream(filePath).pipe(response);
    }
  });

  // Port 0 lets the system pick a free port
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;

  return {
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
