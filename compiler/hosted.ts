import { execFile } from "node:child_process";
import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { resolveLLVMTool } from "./toolchain.js";

const execute = promisify(execFile);
const executable = process.platform === "win32" ? "program.exe" : "program";
const harness = String.raw`#include <inttypes.h>
#include <stdio.h>
extern int32_t elyn_main(void);
static int printed;
void __elyn_print_text(const char *s, uint32_t n) {
    printed = 1;
    fwrite(s, 1, n, stdout);
    putchar('\n');
}
void __elyn_print_i32(int32_t n) { printed = 1; printf("%" PRId32 "\n", n); }
void __elyn_print_u64(uint64_t n) { printed = 1; printf("%" PRIu64 "\n", n); }
int main(void) {
    int32_t result = elyn_main();
    if (!printed) __elyn_print_i32(result);
    return fflush(stdout) == EOF || ferror(stdout);
}
`;

async function link(ir: string, directory: string, llvmBin?: string): Promise<string> {
  const clang = resolveLLVMTool("clang", llvmBin ? { ELYN_LLVM_BIN: llvmBin } : process.env);
  const ll = join(directory, "program.ll"), c = join(directory, "host.c"), binary = join(directory, executable);
  await writeFile(ll, ir);
  await writeFile(c, harness);
  // Clang consumes LLVM IR directly and links the minimal C console entry.
  await execute(clang, ["-Wno-override-module", ll, c, "-o", binary],
    { cwd: directory, windowsHide: true, timeout: 60_000, maxBuffer: 1024 * 1024 });
  return binary;
}

export async function buildExecutable(ir: string, output: string, llvmBin?: string): Promise<void> {
  const path = resolve(output);
  const directory = await mkdtemp(join(dirname(path), ".elyn-"));
  try {
    await rename(await link(ir, directory, llvmBin), path);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function runNative(ir: string, llvmBin?: string): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "elyn-run-"));
  try {
    const binary = await link(ir, directory, llvmBin);
    try {
      const result = await execute(binary, [], { cwd: directory, windowsHide: true, timeout: 10_000,
        maxBuffer: 1024 * 1024, encoding: "utf8" });
      return result.stdout;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      const advice = process.platform === "win32" && /spawn UNKNOWN|EACCES|EPERM/.test(detail)
        ? " Windows may be blocking the executable. Use ELYN preview for integer-only programs."
        : "";
      throw new Error("native execution failed (10s timeout, 1 MiB output limit). " + detail + advice);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
