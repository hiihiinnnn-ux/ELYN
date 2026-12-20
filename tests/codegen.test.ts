import assert from "node:assert/strict";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { compile } from "../compiler/index.js";
import { resolveLLVMTool, runTool } from "../compiler/toolchain.js";
import { directory, root } from "./helpers.js";
import { programs } from "./programs.js";

// These are codegen/link checks, not execution tests. The native suite remains mandatory.
for (const [name, source, expected] of programs) {
  test(`LLVM semantics, native object and C linking: ${name}`, t => {
    const dir = directory(t);
    const ll = join(dir, "module.ll");
    const bc = join(dir, "module.bc");
    writeFileSync(ll, compile(source, `${name}.elyn`));
    runTool(resolveLLVMTool("llvm-as"), [ll, "-o", bc]);
    runTool(resolveLLVMTool("opt"), ["-passes=verify", "-disable-output", bc]);
    for (const level of ["0", "2"]) {
      const optimized = join(dir, `module-O${level}.ll`);
      const obj = join(dir, `module-O${level}.o`);
      runTool(resolveLLVMTool("opt"), [`-passes=default<O${level}>`, "-S", bc, "-o", optimized]);
      if (level === "2") {
        // Independent LLVM optimization must reduce this pure subset to its specified result.
        assert.match(readFileSync(optimized, "utf8"), new RegExp(`ret i32 ${expected}\\b`));
      }
      runTool(resolveLLVMTool("llc"), ["-filetype=obj", "-relocation-model=pic", optimized, "-o", obj]);
      const symbols = runTool(resolveLLVMTool("llvm-nm"), ["--defined-only", "--extern-only", obj]);
      assert.match(symbols, /\bT elyn_main\b/);
      assert.equal(runTool(resolveLLVMTool("llvm-nm"), ["--undefined-only", obj]).trim(), "");
      const headers = runTool(resolveLLVMTool("llvm-readobj"), ["--file-headers", obj]);
      assert.match(headers, /Format: (COFF|elf|Mach-O)/);
      const exe = join(dir, process.platform === "win32" ? `program-O${level}.exe` : `program-O${level}`);
      runTool(resolveLLVMTool("clang"), ["-std=c11", "-Wall", "-Wextra", "-Werror", `-O${level}`,
        join(root, "examples", "harness.c"), obj, "-o", exe]);
      assert.ok(statSync(exe).size > 0);
    }
  });
}
