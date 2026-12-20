import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { compile } from "../compiler/index.js";
import { resolveLLVMTool, runTool } from "../compiler/toolchain.js";
import { directory, root, runCLI } from "./helpers.js";
import { programs } from "./programs.js";

// These tests deliberately fail, rather than skip, when native tools are unavailable.
for (const [name, source, expected] of programs) {
  test(`LLVM verification and native C ABI execution: ${name}`, t => {
    const dir = directory(t);
    const ll = join(dir, "module.ll");
    const bc = join(dir, "module.bc");
    const obj = join(dir, "module.o");
    writeFileSync(ll, compile(source, `${name}.elyn`));
    runTool(resolveLLVMTool("llvm-as"), [ll, "-o", bc]);
    runTool(resolveLLVMTool("opt"), ["-passes=verify", "-disable-output", bc]);
    // Optimizing the ELYN bitcode as well as the harness checks wrapping under optimization.
    for (const level of ["0", "2"]) {
      const optimized = join(dir, `module-O${level}.bc`);
      runTool(resolveLLVMTool("opt"), [`-passes=default<O${level}>`, bc, "-o", optimized]);
      runTool(resolveLLVMTool("llc"), ["-filetype=obj", "-relocation-model=pic", optimized, "-o", obj]);
      const executable = join(dir, process.platform === "win32" ? `program-O${level}.exe` : `program-O${level}`);
      runTool(resolveLLVMTool("clang"), ["-std=c11", "-Wall", "-Wextra", "-Werror", `-O${level}`,
        join(root, "examples", "harness.c"), obj, "-o", executable]);
      const result = spawnSync(executable, [], { encoding: "utf8", timeout: 10_000, windowsHide: true,
        env: { ...process.env, PATH: "", NODE_OPTIONS: "" } });
      if (result.error) {
        throw new Error(`could not execute generated native program '${executable}': ${result.error.message}. Check host application-control restrictions.`, { cause: result.error });
      }
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.trim(), expected);
    }
    const symbols = runTool(resolveLLVMTool("llvm-nm"), ["--defined-only", "--extern-only", obj]);
    assert.match(symbols, /\bT elyn_main\b/);
    const undefinedSymbols = runTool(resolveLLVMTool("llvm-nm"), ["--undefined-only", obj]);
    assert.equal(undefinedSymbols.trim(), "", "ELYN object must have no external runtime references");
  });
}

test("object CLI compiles, links and prints 42; objects contain native machine code", t => {
  const dir = directory(t);
  const obj = join(dir, "answer object.o");
  const result = runCLI(["build", join(root, "examples", "answer.elyn"), "--emit", "obj", "-o", obj]);
  assert.equal(result.status, 0, result.stderr);
  const headers = runTool(resolveLLVMTool("llvm-readobj"), ["--file-headers", obj]);
  assert.match(headers, /Format: (COFF|elf|Mach-O)/);
  const exe = join(dir, process.platform === "win32" ? "answer.exe" : "answer");
  runTool(resolveLLVMTool("clang"), [join(root, "examples", "harness.c"), obj, "-o", exe]);
  assert.equal(runTool(exe, []).trim(), "42");
});

test("LLVM rejects invalid IR", t => {
  const dir = directory(t);
  const bad = join(dir, "invalid.ll");
  writeFileSync(bad, "define i32 @elyn_main() { ret i64 42 }\n");
  assert.throws(() => runTool(resolveLLVMTool("llvm-as"), [bad, "-o", join(dir, "bad.bc")]), /failed.*\n[\s\S]*error:/);
});

test("CLI preserves old output and cleans up on a real LLVM tool failure", t => {
  const dir = directory(t);
  const bin = join(dir, "tools");
  mkdirSync(bin);
  const assembler = resolveLLVMTool("llvm-as");
  const suffix = process.platform === "win32" ? ".exe" : "";
  // Hosted Windows workspaces and temp folders can be on different volumes.
  // Unix symlinks also preserve the real executable's shared-library origin.
  const installFixture = process.platform === "win32" ? copyFileSync : symlinkSync;
  installFixture(assembler, join(bin, `llvm-as${suffix}`));
  // Invoke the real LLVM assembler as llc: it rejects llc's codegen options.
  installFixture(assembler, join(bin, `llc${suffix}`));
  const output = join(dir, "previous.o");
  writeFileSync(output, "previous output");
  const result = runCLI(["build", join(root, "examples", "answer.elyn"), "--emit", "obj", "-o", output],
    { ...process.env, ELYN_LLVM_BIN: bin, PATH: `${dirname(assembler)}${delimiter}${process.env.PATH ?? ""}` });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /tool .*llc.*failed/);
  assert.equal(readFileSync(output, "utf8"), "previous output");
  assert.deepEqual(readdirSync(dir).sort(), ["previous.o", "tools"]);
});

test("CLI reports a publishing failure after codegen", t => {
  const dir = directory(t);
  const marker = join(dir, "marker.txt");
  writeFileSync(marker, "preserved");
  const result = runCLI(["build", join(root, "examples", "answer.elyn"), "--emit", "obj", "-o", dir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /EISDIR|EPERM|EACCES/);
  assert.equal(readFileSync(marker, "utf8"), "preserved");
});
