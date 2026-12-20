import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { compile } from "../compiler/index.js";
import { resolveLLVMTool, runTool } from "../compiler/toolchain.js";
import { directory, root } from "./helpers.js";

test("M1 LLVM verifies C signatures and preserves public/private object linkage at O0/O2", t => {
  const dir = directory(t);
  const ll = join(dir, "interop.ll");
  writeFileSync(ll, compile("export fn plus(v: i32) -> i32 { return private_add(v); }\n" +
    "fn private_add(v: i32) -> i32 { return c_step(v); }\n" +
    "extern fn c_step(v: i32) -> i32; fn main() -> i32 { return plus(41); }"));
  const bc = join(dir, "interop.bc");
  runTool(resolveLLVMTool("llvm-as"), [ll, "-o", bc]);
  for (const level of ["0", "2"]) {
    const optimized = join(dir, `O${level}.bc`);
    const object = join(dir, `O${level}.o`);
    runTool(resolveLLVMTool("opt"), [`-passes=default<O${level}>`, bc, "-o", optimized]);
    runTool(resolveLLVMTool("opt"), ["-passes=verify", "-disable-output", optimized]);
    runTool(resolveLLVMTool("llc"), [`-O=${level}`, "-filetype=obj", "-relocation-model=pic", optimized, "-o", object]);
    const exports = runTool(resolveLLVMTool("llvm-nm"), ["--defined-only", "--extern-only", object]);
    assert.match(exports, /\bT elyn_main\b/);
    assert.match(exports, /\bT elyn_plus\b/);
    assert.doesNotMatch(exports, /__elyn_fn_private_add/);
    const imports = runTool(resolveLLVMTool("llvm-nm"), ["--undefined-only", object]);
    assert.match(imports, /\bU c_step\b/);
    const provider = join(dir, "provider.c");
    writeFileSync(provider, "#include <stdint.h>\nint32_t c_step(int32_t v) { return v + 1; }\n");
    runTool(resolveLLVMTool("clang"), ["-std=c11", "-Wall", "-Wextra", "-Werror", `-O${level}`,
      join(root, "examples/harness.c"), provider, object, "-o", join(dir, `linked-O${level}${process.platform === "win32" ? ".exe" : ""}`)]);
  }
  assert.match(readFileSync(ll, "utf8"), /declare ccc i32 @c_step\(i32\)/);
});

test("M1 missing C provider is a real link failure with the missing symbol", t => {
  const dir = directory(t);
  const ll = join(dir, "missing.ll");
  const obj = join(dir, "missing.o");
  writeFileSync(ll, compile("extern fn c_missing_provider(v: i32) -> i32; fn main() -> i32 { return c_missing_provider(1); }"));
  runTool(resolveLLVMTool("llc"), ["-filetype=obj", "-relocation-model=pic", ll, "-o", obj]);
  assert.throws(() => runTool(resolveLLVMTool("clang"), [join(root, "examples/harness.c"), obj, "-o", join(dir, "missing.exe")]),
    /c_missing_provider/);
});
