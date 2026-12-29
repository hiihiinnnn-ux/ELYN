import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { check, compile } from "../compiler/index.js";
import { preview } from "../compiler/preview.js";
import { definition, symbols } from "../editor/vscode/language.js";
import { directory, program, root, runCLI } from "./helpers.js";

const run = (body: string) => preview(check("fn main() -> i32 { " + body + " }", "demo.elyn"));

test("preview supports exact integers, scoped loops, calls and short-circuit evaluation", () => {
  const code = readFileSync(join(root, "examples", "welcome.elyn"), "utf8");
  assert.equal(preview(check(code)), "Hello from ELYN!\nThe answer is\n42\n");
  assert.equal(run("let n: u64 = 0xffffffffffffffff; println(n); println(n + 1); return 0;"),
    "18446744073709551615\n0\n");
  assert.equal(run("let x: u8 = 0 - 1; println(x >> 15); println(-1 >>> 31); return 2;"), "1\n1\n");
  assert.equal(run("var v: i32 = 2; if (v) { let a: i32 = v; v = a * 21; } return v;"), "42\n");
  assert.equal(preview(check("extern fn stop() -> i32;" + program("0 && stop()"))), "0\n");
  assert.equal(preview(check(program("2147483647 + 1"))), "-2147483648\n");
});

test("println preserves UTF-8, escapes, literal percent signs and embedded zeroes", () => {
  const body = String.raw`println("مرحبا 🌍 100% \"quote\" \\ \u0000"); println(""); return 0;`;
  assert.equal(run(body), "مرحبا 🌍 100% \"quote\" \\ \0\n\n");
  const ir = compile("fn main() -> i32 { " + body + " }");
  assert.match(ir, /private unnamed_addr constant/);
  assert.doesNotMatch(ir, /quote|مرحبا|printf/);
});

test("output hooks are optional, host-only and do not capture existing println functions", () => {
  const old = "fn main() -> i32 { println(41); return println(41); } fn println(x: i32) -> i32 { return x + 1; }";
  assert.doesNotMatch(compile(old), /__elyn_print_/);
  assert.equal(preview(check(old)), "42\n");
  const source = "fn main() -> i32 {\n  println(42); return 0; }";
  assert.throws(() => compile(source, "guest.elyn", { target: "i686-none-elf" }), /guest\.elyn:2:3: error: println requires the host target/);
  assert.throws(() => check("fn f(p: *u32) -> i32 { println(p); return 0; }" + program("0")), /expected integer/);
});

test("preview refuses native providers and bounds nonterminating programs", () => {
  assert.throws(() => preview(check("extern fn read() -> i32;" + program("read()"))), /native provider/);
  assert.throws(() => run("while (1) {} return 0;"), /step limit/);
  assert.throws(() => run('while (1) { println("' + "x".repeat(500) + '"); } return 0;'), /output limit/);
});

test("malformed output statements have positioned diagnostics", () => {
  for (const line of ['println("oops);', 'println("bad\\q");', 'println("\\ud800");', 'println();', 'println(1, 2);']) {
    assert.throws(() => run(line + " return 0;"), /demo\.elyn:1:\d+: error:/);
  }
});

test("editor navigation respects separate namespaces, sibling scopes and comments", () => {
  const source = "fn f(x: i32) -> i32 { return x; } // fn phantom()\n" +
    'fn main() -> i32 { println("fn ghost"); let f: i32 = 1; if (f) { let y: i32 = f; } return f(f); }';
  assert.deepEqual(symbols(source).filter(s => s.kind === "function").map(s => s.name), ["f", "main"]);
  assert.equal(definition(source, source.lastIndexOf("f("))?.kind, "function");
  assert.equal(definition(source, source.lastIndexOf("f)"))?.kind, "local");
  assert.equal(definition(source, source.indexOf("x;"))?.kind, "parameter");
  assert.ok(symbols(source).find(s => s.name === "y")!.end < source.lastIndexOf("return"));
});

test("CLI preview is independent of LLVM and executable failures preserve old files", t => {
  const dir = directory(t);
  const src = join(dir, "hello world.elyn"), exe = join(dir, "test.exe");
  const env = { ...process.env, ELYN_LLVM_BIN: join(dir, "missing") };
  writeFileSync(src, program("42"));
  writeFileSync(exe, "old");
  const p = runCLI(["preview", src], env);
  assert.equal(p.status, 0, p.stderr);
  assert.equal(p.stdout, "42\n");
  for (const args of [["build", src, "--emit", "exe", "-o", exe], ["run", src]]) {
    const result = runCLI(args, env);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /required LLVM tool 'clang'/);
  }
  assert.match(runCLI(["build", src, "--emit", "exe", "-o", exe, "--target", "i686-none-elf"]).stderr, /requires the host target/);
  assert.match(runCLI(["build", src, "--emit", "exe", "-o", src]).stderr, /must differ/);
  assert.match(runCLI(["run", src, "--target", "host"]).stderr, /does not accept options/);
  assert.equal(readFileSync(exe, "utf8"), "old");
  assert.deepEqual(readdirSync(dir).sort(), ["hello world.elyn", "test.exe"]);
});
