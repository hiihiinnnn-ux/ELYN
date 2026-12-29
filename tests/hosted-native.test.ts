import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { directory, root, runCLI } from "./helpers.js";

test("standalone executable runs without Node, LLVM or PATH and matches preview", t => {
  const dir = directory(t);
  const src = join(dir, "native hello.elyn"), exe = join(dir, process.platform === "win32" ? "my program.exe" : "my program");
  writeFileSync(src, `fn main() -> i32 {
    let large: u64 = 0xffffffffffffffff;
    let byte: u8 = 254;
    println("ELYN 100% مرحبا 🌍");
    println(large);
    println(byte);
    println(-42);
    println("");
    return 0;
  }`);
  const result = runCLI(["build", src, "--emit", "exe", "-o", exe]);
  assert.equal(result.status, 0, result.stderr);
  const launched = spawnSync(exe, [], { windowsHide: true, timeout: 10000, encoding: "utf8",
    env: { ...process.env, PATH: "", NODE_OPTIONS: "" } });
  assert.ifError(launched.error);
  assert.equal(launched.status, 0, launched.stderr);
  const expected = "ELYN 100% مرحبا 🌍\n18446744073709551615\n254\n-42\n\n";
  assert.equal(launched.stdout.replaceAll("\r\n", "\n"), expected);
  assert.equal(runCLI(["preview", src]).stdout, expected);
});

test("run compiles and executes both the legacy example and the VS Code starter", () => {
  for (const [file, expected] of [["answer.elyn", "42\n"], ["welcome.elyn", "Hello from ELYN!\nThe answer is\n42\n"]] as const) {
    const run = runCLI(["run", join(root, "examples", file)]);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout.replaceAll("\r\n", "\n"), expected);
  }
});
