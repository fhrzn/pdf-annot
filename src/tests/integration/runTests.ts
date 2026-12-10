import { runTests } from "@vscode/test-electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const projectRoot = path.resolve(".");
const vscodePath = process.env.VSCODE_PATH ?? "/Applications/Visual Studio Code.app/Contents/MacOS/Code";

type Scenario = "with-config" | "without-config";

// The test VS Code gets its own extensions folder holding only a copy of LaTeX Workshop, so the real ~/.vscode/extensions is only read, never written
function makeExtensionsFolderWithLatexWorkshop(): string {
  const userExtensionsFolder = path.join(os.homedir(), ".vscode/extensions");
  const registry = JSON.parse(fs.readFileSync(path.join(userExtensionsFolder, "extensions.json"), "utf8"));
  const entry = registry.find((candidate: { identifier: { id: string } }) => candidate.identifier.id === "james-yu.latex-workshop");
  if (entry === undefined) {
    throw new Error("LaTeX Workshop is not installed in ~/.vscode/extensions, the coexistence check needs it");
  }

  const testExtensionsFolder = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "pdfannot-extensions-"));
  const copiedFolder = path.join(testExtensionsFolder, entry.relativeLocation);
  fs.cpSync(path.join(userExtensionsFolder, entry.relativeLocation), copiedFolder, { recursive: true });

  entry.location = { $mid: 1, path: copiedFolder, scheme: "file" };
  fs.writeFileSync(path.join(testExtensionsFolder, "extensions.json"), JSON.stringify([entry]));
  return testExtensionsFolder;
}

// Each scenario gets its own temp workspace, so the real project and the real VS Code settings are never touched
function makeWorkspace(scenario: Scenario): string {
  // realpath: on macOS the temp folder is behind a symlink (/var -> /private/var), which VS Code file watching does not follow
  const workspace = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "pdfannot-workspace-"));
  fs.copyFileSync(path.join(projectRoot, "src/tests/fixtures/126014744-fixture.pdf"), path.join(workspace, "live.pdf"));

  if (scenario === "with-config") {
    fs.mkdirSync(path.join(workspace, ".vscode"));
    const projectSettings = JSON.parse(fs.readFileSync(path.join(projectRoot, ".vscode/settings.json"), "utf8"));
    const settings = { ...projectSettings, "pdfannot.author": "Test Reader" };
    fs.writeFileSync(path.join(workspace, ".vscode/settings.json"), JSON.stringify(settings, null, 2));
  }
  return workspace;
}

async function runScenario(scenario: Scenario, extensionsFolder: string): Promise<void> {
  console.log(`\n=== scenario: ${scenario} ===`);
  const workspace = makeWorkspace(scenario);
  const userDataFolder = fs.mkdtempSync(path.join(os.tmpdir(), "pdfannot-vscode-user-"));

  await runTests({
    vscodeExecutablePath: vscodePath,
    extensionDevelopmentPath: process.env.PDFANNOT_EXTENSION_FOLDER ?? projectRoot,
    extensionTestsPath: path.join(projectRoot, "dist/tests/integration/index.cjs"),
    extensionTestsEnv: {
      PDFANNOT_SCENARIO: scenario,
      PDFANNOT_PROJECT_ROOT: projectRoot,
      PDFANNOT_WORKSPACE: workspace,
      PDFANNOT_NODE: process.execPath,
      PDFANNOT_LARGE_PDF: process.env.PDFANNOT_LARGE_PDF ?? "",
    },
    launchArgs: [
      workspace,
      "--user-data-dir",
      userDataFolder,
      "--extensions-dir",
      extensionsFolder,
      "--disable-workspace-trust",
      // A window that is hidden or behind other windows is slowed down by Chromium, which makes the viewer drawing, and so the timings, depend on what is on the screen
      "--disable-renderer-backgrounding",
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
    ],
  });
}

async function main(): Promise<void> {
  const extensionsFolder = makeExtensionsFolderWithLatexWorkshop();
  const scenarios: Scenario[] = ["with-config", "without-config"];
  for (const scenario of scenarios) {
    await runScenario(scenario, extensionsFolder);
  }
  console.log("\nall scenarios passed");
}

main().catch((error: Error) => {
  console.error("integration tests failed:", error.message);
  process.exit(1);
});
