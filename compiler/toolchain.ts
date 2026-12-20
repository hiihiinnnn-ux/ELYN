import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

export type LLVMTool = "llvm-as" | "opt" | "llc" | "clang" | "llvm-nm" | "llvm-readobj" | "ld.lld" | "llvm-objdump";

export function resolveLLVMTool(name: LLVMTool, env: NodeJS.ProcessEnv = process.env): string {
  const executable = process.platform === "win32" ? `${name}.exe` : name;
  const localBin = fileURLToPath(new URL("../../.tools/clang+llvm-21.1.8-x86_64-pc-windows-msvc/bin/", import.meta.url));
  const directories = env.ELYN_LLVM_BIN !== undefined
    ? [env.ELYN_LLVM_BIN]
    : [localBin, ...(env.PATH ?? "").split(delimiter).filter(Boolean)];
  for (const directory of directories) {
    const candidate = join(directory, executable);
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`required LLVM tool '${name}' was not found. Install LLVM 21.1.8 and set ELYN_LLVM_BIN to its bin directory (see docs/toolchain.md).`);
}

export function runTool(executable: string, args: readonly string[]): string {
  const result = spawnSync(executable, args, { encoding: "utf8", windowsHide: true, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 });
  if (result.error) throw new Error(`could not run '${executable}': ${result.error.message}`);
  if (result.status !== 0) {
    const details = [result.stderr, result.stdout].filter(Boolean).join("\n").trim();
    throw new Error(`tool '${executable}' failed (${result.signal ?? `exit ${result.status}`})${details ? `:\n${details}` : ""}`);
  }
  return result.stdout;
}
