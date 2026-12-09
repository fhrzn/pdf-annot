import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const workFolder = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "pdfannot-package-"));
const vsixPath = path.join(workFolder, "pdfannot.vsix");

execFileSync("npx", ["vsce", "package", "--pre-release", "--out", vsixPath], { stdio: "inherit" });
execFileSync("unzip", ["-q", vsixPath, "-d", workFolder]);

// The tests run against the files that are inside the .vsix, so a file missing from the package fails here
const extensionFolder = path.join(workFolder, "extension");
console.log(`running the integration tests on ${extensionFolder}`);
execFileSync("node", ["dist/tests/integration/runTests.js"], {
  stdio: "inherit",
  env: { ...process.env, PDFANNOT_EXTENSION_FOLDER: extensionFolder },
});

fs.rmSync(workFolder, { recursive: true });
