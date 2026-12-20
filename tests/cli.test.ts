import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { directory, program, root, runCLI } from "./helpers.js";

test("version matches the package metadata without requiring LLVM", () => {
  const metadata = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };
  const result = runCLI(["--version"], { ...process.env, ELYN_LLVM_BIN: join(root, "absent") });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, `ELYN ${metadata.version}\n`);
});

test("help identifies ELYN and the creator", () => {
  const result = runCLI(["--help"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /experimental.*Ali Raed/);
});

test("check and LLVM emission require no LLVM tools and accept paths with spaces", t => {
  const dir = directory(t);
  const input = join(dir, "answer file.elyn");
  const output = join(dir, "answer file.ll");
  writeFileSync(input, program("6 * 7"));
  const env = { ...process.env, ELYN_LLVM_BIN: join(dir, "absent tools") };
  const checked = runCLI(["check", input], env);
  assert.equal(checked.status, 0, checked.stderr);
  assert.match(checked.stdout, /OK/);
  const emitted = runCLI(["build", input, "-o", output, "--emit", "llvm"], env);
  assert.equal(emitted.status, 0, emitted.stderr);
  assert.match(readFileSync(output, "utf8"), /mul i32 6, 7/);
  assert.deepEqual(readdirSync(dir).sort(), ["answer file.elyn", "answer file.ll"]);
});

for (const args of [[], ["wat"], ["check"], ["build", "examples/answer.elyn"],
  ["build", "examples/answer.elyn", "--emit", "js", "-o", "x"],
  ["check", "examples/answer.elyn", "--unknown"],
  ["build", "examples/answer.elyn", "--emit", "llvm", "--emit", "llvm", "-o", "x"],
  ["build", "examples/answer.elyn", "--emit", "llvm", "-o"],
  ["build", "examples/answer.elyn", "--unknown", "value", "-o", "x"],
]) {
  test(`invalid CLI invocation fails: ${args.join(" ") || "(none)"}`, () => {
    const result = runCLI(args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Usage:/);
  });
}

test("missing files and unwritable output directories fail clearly", t => {
  const dir = directory(t);
  const missing = runCLI(["check", join(dir, "missing.elyn")]);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /ENOENT.*missing\.elyn/);
  const output = runCLI(["build", join(root, "examples", "answer.elyn"), "--emit", "llvm", "-o", join(dir, "missing", "out.ll")]);
  assert.equal(output.status, 1);
  assert.match(output.stderr, /ENOENT/);
});

test("source diagnostics reach stderr, preserve old output, and leave no staging files", t => {
  const dir = directory(t);
  const input = join(dir, "bad.elyn");
  const output = join(dir, "out.ll");
  writeFileSync(input, program("unknown"));
  writeFileSync(output, "previous output");
  const result = runCLI(["build", input, "--emit", "llvm", "-o", output]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /bad\.elyn:1:27: error: unknown local/);
  assert.equal(readFileSync(output, "utf8"), "previous output");
  assert.equal(readdirSync(dir).length, 2);
});

test("missing LLVM produces a useful error and preserves previous output", t => {
  const dir = directory(t);
  const output = join(dir, "out.o");
  writeFileSync(output, "previous output");
  const result = runCLI(["build", join(root, "examples", "answer.elyn"), "--emit", "obj", "-o", output],
    { ...process.env, ELYN_LLVM_BIN: join(dir, "absent") });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /required LLVM tool 'llvm-as' was not found.*ELYN_LLVM_BIN/);
  assert.equal(readFileSync(output, "utf8"), "previous output");
  assert.deepEqual(readdirSync(dir), ["out.o"]);
});

test("a build cannot overwrite its input", t => {
  const dir = directory(t);
  const input = join(dir, "source.elyn");
  const source = program("42");
  writeFileSync(input, source);
  const result = runCLI(["build", input, "--emit", "llvm", "-o", input]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /output path must differ/);
  assert.equal(readFileSync(input, "utf8"), source);
  assert.equal(existsSync(input), true);
});
