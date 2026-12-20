import { readFileSync } from "node:fs";
import { join } from "node:path";
import { program, root } from "./helpers.js";

export const programs: readonly [string, string, string][] = [
  ["answer", readFileSync(join(root, "examples", "answer.elyn"), "utf8"), "42"],
  ["locals and parentheses", readFileSync(join(root, "examples", "precedence.elyn"), "utf8"), "42"],
  ["multiply before add", program("2 + 3 * 4"), "14"],
  ["parentheses", program("(2 + 3) * 4"), "20"],
  ["left associative subtraction", program("20 - 5 - 3"), "12"],
  ["unary precedence", program("-2 * 3 + 10"), "4"],
  ["double minus", program("10--2"), "12"],
  ["negated parentheses", program("-(2 + 3) * 4"), "-20"],
  ["negative return", program("-42"), "-42"],
  ["zero", program("0"), "0"],
  ["maximum", program("2147483647"), "2147483647"],
  ["minimum literal", program("-2147483648"), "-2147483648"],
  ["addition overflow", readFileSync(join(root, "examples", "wrapping.elyn"), "utf8"), "-2147483648"],
  ["subtraction overflow", program("-2147483648 - 1"), "2147483647"],
  ["multiply overflow", program("65536 * 65536"), "0"],
  ["negation overflow", program("-(-2147483648)"), "-2147483648"],
  ["literal reduction", program("4294967296"), "0"],
  ["beyond number precision", program("9007199254740993"), "1"],
  ["very large integer", program("18446744073709551615"), "-1"],
  ["SSA local names", "fn main() -> i32 { let v0: i32 = 10 * 4; let __proto__: i32 = v0 + 2; return __proto__; }", "42"],
];
