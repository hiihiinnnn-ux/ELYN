import assert from "node:assert/strict";
import test from "node:test";
import { check, compile } from "../compiler/index.js";
import { DiagnosticError } from "../compiler/diagnostics.js";
import { program } from "./helpers.js";

const helper = "fn add(a: i32, b: i32) -> i32 { return a + b; }";
test("forward signatures resolve calls, parameters and nested calls", () => {
  const source = program("add(add(1, 2), 39)") + helper;
  const ast = check(source);
  assert.equal(ast.functions.length, 2);
  assert.equal(ast.signatures.get("add")?.parameters.length, 2);
  const ir = compile(source);
  assert.match(ir, /define internal ccc i32 @__elyn_fn_add\(i32 %p0, i32 %p1\)/);
  assert.match(ir, /call ccc i32 @__elyn_fn_add\(i32 1, i32 2\)/);
  assert.match(ir, /call ccc i32 @__elyn_fn_add\(i32 %v0, i32 39\)/);
  assert.match(ir, /add i32 %p0, %p1/);
});

test("exports and externs have distinct, specified C ABI symbols", () => {
  const ir = compile("export fn plus(v: i32) -> i32 { return c_step(v); }\n" +
    program("plus(40)") + "\nextern fn c_step(v: i32) -> i32;");
  assert.match(ir, /declare ccc i32 @c_step\(i32\)/);
  assert.match(ir, /define ccc i32 @elyn_plus\(i32 %p0\)/);
  assert.match(ir, /call ccc i32 @c_step\(i32 %p0\)/);
  assert.match(ir, /define ccc i32 @elyn_main\(\)/);
  assert.doesNotMatch(ir, /\b(?:nsw|nuw|readnone|memory\(none\)|alloca)\b/);
});

test("zero-argument helpers and explicit export of main are accepted", () => {
  const ir = compile("export fn main() -> i32 { return answer(); } fn answer() -> i32 { return 42; }");
  assert.match(ir, /call ccc i32 @__elyn_fn_answer\(\)/);
});

test("each function has a separate parameter/binding scope", () => {
  check("fn a(x: i32) -> i32 { let value: i32 = x; return value; }\n" +
    "fn b(x: i32) -> i32 { let value: i32 = x + 1; return value; }\n" + program("a(b(41))"));
});

test("function and value namespaces are separate and immutable values are snapshots", () => {
  const ir = compile("fn main() -> i32 { let add: i32 = 40; let saved: i32 = add; return add(saved, 2); }" + helper);
  assert.match(ir, /call ccc i32 @__elyn_fn_add\(i32 40, i32 2\)/);
});

test("contextual modifiers preserve M0 local names", () => {
  check("fn main() -> i32 { let extern: i32 = 20; let export: i32 = 22; return extern + export; }");
});

test("binary operands and nested arguments emit side effects left to right", () => {
  const ir = compile("extern fn mark(v: i32) -> i32;\n" + helper + program("add(mark(1), add(mark(2), mark(3))) + mark(4)"));
  const calls = [...ir.matchAll(/call ccc i32 @mark\(i32 (\d)\)/g)].map(match => match[1]);
  assert.deepEqual(calls, ["1", "2", "3", "4"]);
  assert.ok(ir.indexOf("@mark(i32 3)") < ir.indexOf("@__elyn_fn_add(i32 %v1, i32 %v2)"));
});

test("arithmetic in functions retains exact literals and wrapping operations", () => {
  const ir = compile(program("wrap(9007199254740993)") + "fn wrap(x: i32) -> i32 { return -(x * 2147483648) - 1; }");
  assert.match(ir, /call ccc i32 @__elyn_fn_wrap\(i32 1\)/);
  assert.match(ir, /mul i32 %p0, -2147483648/);
  assert.doesNotMatch(ir, /\b(?:nsw|nuw)\b/);
});

const invalid: readonly [string, string, RegExp][] = [
  ["undefined function", program("other(1)"), /undefined function 'other'/],
  ["too few arguments", helper + program("add(1)"), /expects 2 argument\(s\), received 1/],
  ["too many arguments", helper + program("add(1, 2, 3)"), /expects 2 argument\(s\), received 3/],
  ["extern argument count", "extern fn c(v: i32) -> i32;" + program("c()"), /expects 1 argument/],
  ["unsupported parameter type", "fn f(v: u128) -> i32 { return 1; }" + program("f(1)"), /unsupported type 'u128'/],
  ["wrong extern parameter type", "extern fn c(v: bool) -> i32;" + program("c(1)"), /unsupported type 'bool'/],
  ["wrong extern return type", "extern fn c() -> void;" + program("c()"), /unsupported type 'void'/],
  ["wrong helper return type", "fn f() -> bool { return 1; }" + program("f()"), /unsupported type 'bool'/],
  ["string argument", helper + program('add("x", 1)'), /unsupported character/],
  ["non-i32 argument name", helper + program("add(true, 1)"), /unknown local 'true'/],
  ["duplicate parameter", "fn f(x: i32, x: i32) -> i32 { return x; }" + program("0"), /duplicate parameter 'x'/],
  ["parameter redeclaration", "fn f(x: i32) -> i32 { let x: i32 = 2; return x; }" + program("0"), /duplicate local declaration 'x'/],
  ["parameter escapes", "fn f(x: i32) -> i32 { return x; }" + program("x"), /unknown local 'x'/],
  ["binding escapes", "fn f() -> i32 { let x: i32 = 1; return x; }" + program("x"), /unknown local 'x'/],
  ["duplicate helper", helper + helper + program("0"), /duplicate function declaration 'add'/],
  ["duplicate extern", "extern fn c() -> i32; extern fn c() -> i32;" + program("0"), /duplicate function declaration 'c'/],
  ["extern-definition conflict", "extern fn f() -> i32; fn f() -> i32 { return 1; }" + program("0"), /conflicting function declaration 'f'/],
  ["conflicting arity", "extern fn c() -> i32; extern fn c(v: i32) -> i32;" + program("0"), /conflicting function declaration 'c'/],
  ["extern entry", "extern fn main() -> i32;", /'main' must be defined/],
  ["reserved entry symbol", "extern fn elyn_main() -> i32;" + program("0"), /reserved symbol prefix/],
  ["reserved export collision", "export fn f() -> i32 { return 0; } extern fn elyn_f() -> i32;" + program("0"), /reserved symbol prefix/],
  ["reserved private collision", "extern fn __elyn_fn_f() -> i32;" + program("0"), /reserved symbol prefix/],
  ["direct recursion", "fn f() -> i32 { return f(); }" + program("f()"), /recursive calls are not supported/],
  ["mutual recursion", "fn f() -> i32 { return g(); } fn g() -> i32 { return f(); }" + program("0"), /recursive calls are not supported/],
  ["missing helper return", "fn f(x: i32) -> i32 { let y: i32 = x; }" + program("0"), /function 'f' must return/],
  ["function as a value", helper + program("add"), /unknown local 'add'/],
  ["local called as function", "fn main() -> i32 { let f: i32 = 1; return f(); }", /undefined function 'f'/],
  ["extern body", "extern fn f() -> i32 { return 1; }" + program("0"), /expected ";"/],
  ["export without body", "export fn f() -> i32;" + program("0"), /expected "\{"/],
  ["missing parameter type", "fn f(x) -> i32 { return x; }" + program("0"), /expected ":"/],
  ["trailing parameter comma", "fn f(x: i32,) -> i32 { return x; }" + program("0"), /expected parameter name/],
  ["trailing argument comma", helper + program("add(1, 2,)"), /expected an integer/],
  ["call assignment", helper + "fn main() -> i32 { let x: i32 = 1; x = add(1, 2); return x; }", /cannot assign to immutable 'x'/],
];
for (const [name, source, message] of invalid) {
  test(`M1 rejects ${name} with filename, line and column`, () => {
    assert.throws(() => check(source, "functions.elyn"), (error: unknown) => {
      assert.ok(error instanceof DiagnosticError);
      assert.match(error.message, /^functions\.elyn:\d+:\d+: error: /);
      assert.match(error.message, message);
      return true;
    });
  });
}

test("call diagnostics retain precise coordinates across CRLF", () => {
  assert.throws(() => check("fn main() -> i32 {\r\n    return unknown(1);\r\n}", "calls.elyn"),
    /calls\.elyn:2:12: error: undefined function 'unknown'/);
});

test("nested calls use the same diagnostic depth limit as M0 expressions", () => {
  assert.throws(() => check(program("f(".repeat(300) + "0" + ")".repeat(300)), "deep.elyn"),
    /deep\.elyn:1:\d+: error: expression exceeds nesting limit of 256/);
});

test("long acyclic call graphs are analyzed without host recursion", () => {
  const functions = Array.from({ length: 4000 }, (_, index) =>
    `fn f${index}() -> i32 { return ${index === 3999 ? "42" : `f${index + 1}()`}; }`).join("\n");
  check(program("f0()") + functions);
});
