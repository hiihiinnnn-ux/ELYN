import assert from "node:assert/strict";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { compile } from "../compiler/index.js";
import { resolveLLVMTool, runTool } from "../compiler/toolchain.js";
import { directory, root } from "./helpers.js";
import { programs } from "./programs.js";
import { resolveTarget } from "../compiler/targets.js";

test("all integer conversions, indexed widths and binary operators lower without runtime imports", t => {
  const dir = directory(t);
  const types = ["i32", "u8", "u16", "u32", "u64"];
  const arithmetic = ["+", "-", "*", "<<", ">>", ">>>", "&", "|", "^"];
  const predicates = ["<", "<=", ">", ">=", "==", "!=", "&&", "||"];
  const source = ["fn main() -> i32 { return 42; }"];
  for (const from of types) {
    for (const to of types) {
      source.push(`export fn convert_${from}_${to}(p: *${from}, q: *${to}, i: u32) -> ${to} {
        unsafe { q[i] = p[i] as ${to}; return q[i]; }
      }`);
    }
    for (const [i, op] of [...arithmetic, ...predicates].entries()) {
      const result = predicates.includes(op) ? "i32" : from;
      source.push(`export fn op_${i}_${from}(x: ${from}, y: ${from}) -> ${result} { return x ${op} y; }`);
    }
  }
  for (const target of ["host", "i686-none-elf"] as const) {
    const config = resolveTarget(target);
    const ll = join(dir, target + ".ll");
    writeFileSync(ll, compile(source.join("\n"), "widths.elyn", { target }));
    for (const level of ["0", "2"]) {
      const bc = join(dir, `${target}-O${level}.bc`);
      const obj = join(dir, `${target}-O${level}.o`);
      runTool(resolveLLVMTool("opt"), [`-passes=default<O${level}>,verify`, ll, "-o", bc]);
      runTool(resolveLLVMTool("llc"), [`-O=${level}`, "-filetype=obj", `-relocation-model=${config.relocation}`,
        ...config.llcArgs, bc, "-o", obj]);
      assert.equal(runTool(resolveLLVMTool("llvm-nm"), ["--undefined-only", obj]).trim(), "");
    }
  }
});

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
