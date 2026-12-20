import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import type { TestContext } from "node:test";

export const root = fileURLToPath(new URL("../../", import.meta.url));
export const cli = join(root, "dist", "cli", "main.js");
export function directory(t: TestContext): string {
  const path = mkdtempSync(join(tmpdir(), "elyn test "));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}
export function runCLI(args: string[], env: NodeJS.ProcessEnv = process.env) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: root, env, encoding: "utf8", timeout: 60_000, windowsHide: true,
  });
}
export const program = (expression: string): string => `fn main() -> i32 { return ${expression}; }`;
