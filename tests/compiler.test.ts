import assert from "node:assert/strict";
import test from "node:test";
import { check, compile } from "../compiler/index.js";
import { DiagnosticError } from "../compiler/diagnostics.js";
import { program } from "./helpers.js";

test("precedence, grouping, left associativity, and unary minus form the expected AST", () => {
  const ast = check(program("-(2 + 3) * 4 - 5 - 6"));
  const entry = ast.functions[0]!;
  assert.equal(entry.kind, "function");
  if (entry.kind !== "function") return;
  const statement = entry.statements[0]!;
  assert.equal(statement.kind, "return");
  if (statement.kind !== "return") return;
  const stripPositions = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (key, item: unknown) =>
    key === "position" ? undefined : typeof item === "bigint" ? item.toString() : item));
  assert.deepEqual(stripPositions(statement.expression), {
    kind: "binary", operator: "-",
    left: { kind: "binary", operator: "-", left: {
      kind: "binary", operator: "*",
      left: { kind: "negate", operand: { kind: "binary", operator: "+",
        left: { kind: "integer", value: "2" }, right: { kind: "integer", value: "3" } } },
      right: { kind: "integer", value: "4" },
    }, right: { kind: "integer", value: "5" } },
    right: { kind: "integer", value: "6" },
  });
});

test("declarations resolve in order, including prototype-like names", () => {
  const ir = compile("fn main() -> i32 { let __proto__: i32 = 40; let constructor: i32 = __proto__ + 2; return constructor; }");
  assert.match(ir, /define ccc i32 @elyn_main\(\)/);
  assert.match(ir, /add i32 40, 2/);
  assert.doesNotMatch(ir, /\b(?:alloca|load|store|declare|call|nsw|nuw)\b/);
});

test("integer text never passes through a JavaScript number", () => {
  assert.match(compile(program("9007199254740993")), /ret i32 1/);
  assert.match(compile(program("18446744073709551615")), /ret i32 -1/);
  assert.match(compile(program("00042")), /ret i32 42/);
});

test("excessive expression nesting and depth give diagnostics instead of stack failures", () => {
  for (const expression of ["(".repeat(300) + "1" + ")".repeat(300), "-".repeat(300) + "1",
    Array<string>(300).fill("1").join("+"), Array<string>(300).fill("1").join("*")]) {
    assert.throws(() => check(program(expression), "deep.elyn"), /deep\.elyn:1:\d+: error: expression exceeds (?:nesting|depth) limit of 256/);
  }
});

const invalid: readonly [string, string, RegExp][] = [
  ["wrong function name", "fn start() -> i32 { return 0; }", /requires the entry function 'main'/],
  ["wrong return type", "fn main() -> u32 { return 0; }", /unsupported type 'u32'/],
  ["wrong local type", "fn main() -> i32 { let x: bool = 1; return x; }", /unsupported type 'bool'/],
  ["duplicate local", "fn main() -> i32 { let x: i32 = 1; let x: i32 = 2; return x; }", /duplicate local declaration 'x'/],
  ["unknown local", program("missing"), /unknown local 'missing'/],
  ["forward reference", "fn main() -> i32 { let x: i32 = y; let y: i32 = 2; return x; }", /unknown local 'y'/],
  ["self reference", "fn main() -> i32 { let x: i32 = x; return x; }", /unknown local 'x'/],
  ["missing return", "fn main() -> i32 { let x: i32 = 1; }", /must return an i32/],
  ["empty function", "fn main() -> i32 {}", /must return an i32/],
  ["unreachable declaration", "fn main() -> i32 { return 1; let x: i32 = 2; }", /unreachable statement/],
  ["second return", "fn main() -> i32 { return 1; return 2; }", /unreachable statement/],
  ["missing semicolon", "fn main() -> i32 { return 42 }", /expected ";"/],
  ["missing closing brace", "fn main() -> i32 { return 42;", /expected "}".*end of file/],
  ["missing expression", "fn main() -> i32 { return ; }", /expected an integer/],
  ["unclosed parentheses", program("(1 + 2"), /expected "\)"/],
  ["empty input", "", /expected "fn".*end of file/],
  ["division", program("4 / 2"), /unsupported character/],
  ["block comment", "/* comment */\n" + program("1"), /unsupported character/],
  ["float", program("1.5"), /unsupported character/],
  ["malformed hexadecimal", program("0xffz"), /invalid hexadecimal/],
  ["exponent", program("1e3"), /expected ";"/],
  ["entry function argument", "fn main(x: i32) -> i32 { return x; }", /'main' must have no parameters/],
  ["duplicate entry function", program("1") + "\n" + program("2"), /duplicate function declaration 'main'/],
  ["recursive entry call", program("main()"), /recursive calls are not supported/],
  ["assignment", "fn main() -> i32 { let x: i32 = 1; x = 2; return x; }", /cannot assign to immutable 'x'/],
  ["unary plus", program("+1"), /expected an integer/],
  ["block", "fn main() -> i32 { { return 1; } }", /expected declaration/],
];
for (const [name, source, message] of invalid) {
  test(`rejects ${name} with a source location`, () => {
    assert.throws(() => check(source, "invalid.elyn"), (error: unknown) => {
      assert.ok(error instanceof DiagnosticError);
      assert.match(error.message, /^invalid\.elyn:\d+:\d+: error: /);
      assert.match(error.message, message);
      return true;
    });
  });
}

test("diagnostics track filename and exact CRLF, LF, and CR coordinates", () => {
  for (const newline of ["\r\n", "\n", "\r"]) {
    assert.throws(() => check(`fn main() -> i32 {${newline}    return missing;${newline}}`, "path with spaces/bad.elyn"),
      /path with spaces\/bad\.elyn:2:12: error: unknown local 'missing'/);
  }
  assert.throws(() => check("fn main() -> i32 {\n\treturn 1 / 2;\n}", "bad.elyn"), /bad\.elyn:2:11: error: unsupported character/);
});
