import assert from "node:assert/strict";
import test from "node:test";
import { check, compile } from "../compiler/index.js";
import { program } from "./helpers.js";

test("line comments, exact hexadecimal integers and CRLF coordinates", () => {
  assert.match(compile("// comment\n" + program("0xff")), /ret i32 255/);
  assert.match(compile(program("0X1000000000000002A") + "// EOF"), /ret i32 42/);
  assert.throws(() => check("fn main() -> i32 { // @\r\n    return 0x; }", "hex.elyn"),
    /hex\.elyn:2:12: error: invalid hexadecimal integer/);
});

test("contextual words remain valid as local and function names", () => {
  check("fn if(while: i32) -> i32 { let var: i32 = while; return var; }" +
    "fn main() -> i32 { let else: i32 = if(42); return else; }");
  check("fn main() -> i32 { var else: i32 = 0; if (else) {} else = 42; return else; }");
});

test("an inner mutable declaration gets one entry slot even in a loop", () => {
  const ir = compile("fn main() -> i32 { var n: i32 = 5; while (n) { var step: i32 = 1; n = n - step; } return n; }");
  const entry = ir.split("  br label")[0]!;
  assert.equal(entry.match(/alloca i32/g)?.length, 2);
  assert.equal(ir.match(/alloca i32/g)?.length, 2);
});

test("nested complete returns and sibling names are valid", () => {
  check("fn main() -> i32 { if (1) { let a: i32 = 1; if (a) { return 42; } else { return 1; } }" +
    "else { var a: i32 = 2; return a; } }");
});

test("excessive block nesting reports an ELYN location", () => {
  const source = "fn main() -> i32 {" + "if (1) {".repeat(130) + "}".repeat(130) + "return 0; }";
  assert.throws(() => check(source, "blocks.elyn"), /blocks\.elyn:1:\d+: error: block nesting exceeds limit/);
});

const bad: readonly [string, string, RegExp][] = [
  ["loop return alone", "while (1) { return 0; }", /must return an i32/],
  ["partial branch", "if (1) { return 0; } else { let x: i32 = 0; }", /must return an i32/],
  ["unreachable join", "if (1) { return 0; } else { return 1; } return 2;", /unreachable/],
  ["loop escape", "while (0) { var a: i32 = 3; } return a;", /unknown local 'a'/],
  ["branch escape", "if (1) { var x: i32 = 1; } else { x = 2; } return 0;", /unknown local 'x'/],
  ["shadow", "let x: i32 = 1; if (0) { var x: i32 = 2; } return x;", /duplicate local/],
  ["self initialization", "var n: i32 = n; return n;", /unknown local/],
  ["missing var initializer", "var n: i32; return n;", /expected "="/],
  ["assignment expression", "var n: i32 = 0; if (n = 1) { return 1; } return n;", /expected "\)"/],
  ["unknown call statement", "log(2); return 0;", /undefined function/],
  ["unselected recursive call", "if (0) { main(); } return 1;", /recursive calls/],
  ["short-circuit recursion", "return 0 && main();", /recursive calls/],
  ["unknown condition", "while (nope) {} return 2;", /unknown local/],
  ["dangling else", "else { return 2; }", /expected declaration/],
  ["expression statement", "2 + 2; return 0;", /expected declaration/],
];
for (const [name, body, diagnostic] of bad) {
  test("rejects " + name, () => {
    assert.throws(() => check("fn main() -> i32 {\n" + body + "\n}", "bad.elyn"), (error: Error) => {
      assert.match(error.message, /^bad\.elyn:\d+:\d+: error:/);
      assert.match(error.message, diagnostic);
      return true;
    });
  });
}
