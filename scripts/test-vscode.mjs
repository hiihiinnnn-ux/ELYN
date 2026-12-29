import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "elyn editor "));
const code = process.env.ELYN_CODE ?? (process.platform === "win32"
  ? join(process.env.LOCALAPPDATA, "Programs/Microsoft VS Code/Code.exe") : "code");
const report = join(temp, "verified.txt");
mkdirSync(join(temp, "profile/User"), { recursive: true });
writeFileSync(join(temp, "profile/User/settings.json"), JSON.stringify({ "git.enabled": false, "git.useIntegratedAskPass": false }));
try {
  const run = spawnSync(code, ["--user-data-dir=" + join(temp, "profile"), "--extensions-dir=" + join(temp, "extensions"),
    "--disable-extension", "vscode.git", "--skip-welcome", "--skip-release-notes", "--disable-updates",
    "--extensionDevelopmentPath=" + (process.env.ELYN_EXTENSION_PATH ?? join(root, "build/vscode")),
    "--extensionTestsPath=" + join(root, "editor/vscode/smoke.cjs")],
    { env: { ...process.env, ELYN_EDITOR_REPORT: report }, windowsHide: true, encoding: "utf8", timeout: 90000 });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error("VS Code test failed.\n" + run.stdout + run.stderr);
  console.log(readFileSync(report, "utf8"));
} finally {
  try {
    await rm(temp, { recursive: true, force: true });
  } catch (error) {
    console.warn("Temporary profile cleanup failed:", error.message);
  }
}
