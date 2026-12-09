import { build } from "esbuild";
import fs from "node:fs";

const pdfjsFolder = "node_modules/pdfjs-dist";
const webviewOutput = "dist/webview";

await build({
  entryPoints: ["src/webview/main.ts"],
  outfile: `${webviewOutput}/main.js`,
  bundle: true,
  format: "esm",
  target: "es2022",
});

// The extension runs in VS Code's Node, which loads CommonJS. mupdf stays outside the bundle because it ships a .wasm file.
await build({
  entryPoints: ["src/extension/extension.ts"],
  outfile: "dist/extension.cjs",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["vscode", "mupdf"],
});

// The tests that run inside VS Code, started by dist/tests/integration/runTests.js
await build({
  entryPoints: ["src/tests/integration/index.ts"],
  outfile: "dist/tests/integration/index.cjs",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["vscode", "mupdf"],
});

fs.copyFileSync(`${pdfjsFolder}/build/pdf.worker.mjs`, `${webviewOutput}/pdf.worker.mjs`);
fs.copyFileSync(`${pdfjsFolder}/web/pdf_viewer.css`, `${webviewOutput}/pdf_viewer.css`);
fs.copyFileSync("src/webview/viewer.css", `${webviewOutput}/viewer.css`);
fs.copyFileSync("src/webview/index.html", `${webviewOutput}/index.html`);

for (const dataFolder of ["cmaps", "standard_fonts", "wasm"]) {
  fs.cpSync(`${pdfjsFolder}/${dataFolder}`, `${webviewOutput}/pdfjs/${dataFolder}`, { recursive: true });
}

console.log("built dist/extension.cjs and dist/webview/");
