import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { compile } from "../compiler/index.js";
import { resolveTarget } from "../compiler/targets.js";
import { directory, program, root, runCLI } from "./helpers.js";

test("explicit host target preserves the existing LLVM output exactly", () => {
  assert.equal(compile(program("42")), compile(program("42"), "<input>", { target: "host" }));
  assert.doesNotMatch(compile(program("42")), /target triple|target datalayout|nounwind/);
});

test("freestanding target has an explicit 32-bit ABI and no SIMD or unwinding", () => {
  const ir = compile("extern fn hook(v: i32) -> i32; fn main() -> i32 { return hook(42); }", "target.elyn", { target: "i686-none-elf" });
  assert.match(ir, /target triple = "i686-unknown-none-elf"/);
  assert.match(ir, /target datalayout = "e-m:e-p:32:32-/);
  assert.match(ir, /define ccc i32 @elyn_main\(\) nounwind/);
  assert.match(ir, /declare ccc i32 @hook\(i32\) nounwind/);
  assert.match(ir, /"target-features"="-mmx,-sse,-sse2,-x87"/);
  assert.equal(resolveTarget("i686-none-elf").relocation, "static");
});

test("unknown and prototype-like target names are rejected explicitly", () => {
  for (const target of ["x86_64", "__proto__", "constructor", ""])
    assert.throws(() => resolveTarget(target), /unsupported target.*supported targets: host, i686-none-elf/);
});

test("cross-target LLVM text emission still requires no external tools", t => {
  const dir = directory(t);
  const src = join(dir, "source.elyn");
  const out = join(dir, "kernel.ll");
  writeFileSync(src, program("2147483647 + 1"));
  const result = runCLI(["build", src, "--emit", "llvm", "--target", "i686-none-elf", "-o", out],
    { ...process.env, ELYN_LLVM_BIN: join(dir, "absent") });
  assert.equal(result.status, 0, result.stderr);
  assert.match(readFileSync(out, "utf8"), /add i32 2147483647, 1/);
});

test("invalid or repeated build targets fail without replacing existing output", t => {
  const dir = directory(t);
  const src = join(dir, "source.elyn"), out = join(dir, "out.ll");
  writeFileSync(src, program("42"));
  writeFileSync(out, "previous");
  for (const options of [["--target", "bad"], ["--target", "host", "--target", "host"]]) {
    const result = runCLI(["build", src, "--emit", "llvm", "-o", out, ...options]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /unsupported target|invalid or duplicate option/);
    assert.equal(readFileSync(out, "utf8"), "previous");
  }
});

test("check remains target independent and rejects build options", () => {
  const result = runCLI(["check", join(root, "examples/answer.elyn"), "--target", "i686-none-elf"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /check.*does not accept options/);
});

test("missing QEMU is an explicit failure and never recorded as a boot", t => {
  const dir = directory(t);
  const result = spawnSync(process.execPath, [join(root, "scripts/test-kernel-qemu.mjs"), "--out-dir", dir,
    "--qemu", join(dir, "not-installed")], { encoding: "utf8", windowsHide: true, timeout: 15_000 });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /QEMU is unavailable/);
  const report = JSON.parse(readFileSync(join(dir, "qemu-report.json"), "utf8")) as { status: string; bootTested: boolean };
  assert.equal(report.status, "failed");
  assert.equal(report.bootTested, false);
});
