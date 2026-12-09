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

export async function startStaticServer(rootFolder: string): Promise<StaticServer> {
  const root = path.resolve(rootFolder);

  const server = http.createServer((request, response) => {
    const requestedPath = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
    const filePath = path.join(root, requestedPath);
    const staysInsideRoot = filePath.startsWith(root);

    if (!staysInsideRoot || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      response.writeHead(404);
      response.end("not found");
      return;
    }

    const contentType = contentTypes[path.extname(filePath)] ?? "application/octet-stream";
    response.writeHead(200, { "Content-Type": contentType });
    fs.createReadStream(filePath).pipe(response);
  });

  // Port 0 lets the system pick a free port
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;

  return {
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
