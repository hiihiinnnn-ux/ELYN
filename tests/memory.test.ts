import assert from "node:assert/strict";
import test from "node:test";
import { check, compile } from "../compiler/index.js";

const main = "fn main() -> i32 { return 42; }";

test("unsigned shifts are width-masked, unsigned order is distinct and arithmetic wraps", () => {
  for (const width of [8, 16, 32, 64]) {
    const type = "u" + width;
    const ir = compile(`fn test(a: ${type}) -> i32 { return (1 + a >> ${width}) < a; }` + main);
    assert.ok(ir.includes(`and i${width} ${width}, ${width - 1}`));
    assert.ok(ir.includes("lshr i" + width));
    assert.ok(ir.includes("icmp ult i" + width));
    assert.doesNotMatch(ir, /\b(nuw|nsw|exact)\b/);
  }
});

test("wide constants remain exact and explicit casts choose signed or unsigned extension", () => {
  const ir = compile(`fn wide() -> u64 { return 9007199254740993; }
    fn extend(a: i32, b: u32) -> u16 { return (a as u64 + b as u64) as u16; }` + main);
  assert.match(ir, /ret i64 9007199254740993/);
  assert.match(ir, /sext i32 %p0 to i64/);
  assert.match(ir, /zext i32 %p1 to i64/);
  assert.match(ir, /trunc i64 %v\d+ to i16/);
});

test("i686 and host lower typed memory with scaled unsigned indices and conservative alignment", () => {
  const source = `export fn copy(p: *u16, i: u32) -> u16 {
    var dest: *u16 = p;
    unsafe { dest[i] = p[0]; return dest[i]; }
  }` + main;
  for (const target of ["host", "i686-none-elf"] as const) {
    const ir = compile(source, "copy.elyn", { target });
    assert.match(ir, /alloca ptr/);
    assert.match(ir, /load volatile i16, ptr %v\d+, align 1/);
    assert.match(ir, /store volatile i16 %v\d+, ptr %v\d+, align 1/);
    assert.doesNotMatch(ir, /inbounds|inttoptr|ptrtoint/);
    if (target === "host") {
      assert.match(ir, /zext i32 %p1 to i64/);
      assert.match(ir, /getelementptr i16, ptr %v\d+, i64 %v\d+/);
    } else {
      assert.match(ir, /getelementptr i16, ptr %v\d+, i32 %p1/);
      assert.doesNotMatch(ir, /to i64/);
    }
  }
});

test("narrow unsigned C ABI agrees across calls, declarations and definitions", () => {
  const source = "extern fn narrow(x: u16) -> u8; export fn f(x: u16) -> u8 { return narrow(x); }" + main;
  const ir = compile(source, "narrow.elyn", { target: "i686-none-elf" });
  assert.match(ir, /declare ccc zeroext i8 @narrow\(i16 zeroext\)/);
  assert.match(ir, /define ccc zeroext i8 @elyn_f\(i16 zeroext %p0\)/);
  assert.match(ir, /call ccc zeroext i8 @narrow\(i16 zeroext %p0\)/);
  if (process.platform === "win32") assert.doesNotMatch(compile(source), /zeroext/);
});

test("unsafe blocks carry definite returns, lexical scope and contextual names", () => {
  check("fn as(unsafe: *u8) -> u8 { unsafe { if (unsafe[0]) { return unsafe[1]; } else { return 0; } } }" + main);
  check("fn main() -> i32 { let as: i32 = 42; let unsafe: i32 = as; return unsafe; }");
});

for (const [name, body, reason] of [
  ["write outside unsafe", "p[0] = 1;", /requires an unsafe block/],
  ["read after unsafe", "unsafe {} let n: u16 = p[0];", /requires an unsafe block/],
  ["escaping local", "unsafe { let a: u16 = p[0]; } return a as i32;", /unknown local 'a'/],
  ["immutable pointer", "unsafe { p = p; }", /cannot assign to immutable/],
  ["wrong value width", "unsafe { p[0] = j; }", /expected u16, found u32/],
  ["signed index", "unsafe { p[i] = 1; }", /expected u32, found i32/],
  ["pointer arithmetic", "let a: *u16 = p + 1;", /expected integer/],
  ["pointer condition", "if (p) {}", /expected integer/],
  ["integer as pointer", "let q: *u16 = 1 as *u16;", /cannot cast to a pointer/],
  ["pointer as integer", "return p as i32;", /expected integer/],
  ["incompatible pointer", "let q: *u32 = p;", /expected \*u32/],
  ["unsigned literal overflow", "let x: u64 = 18446744073709551616;", /out of range for u64/],
  ["unreachable after unsafe", "unsafe { return 0; } return 1;", /unreachable/],
  ["mixed signedness", "return i + j;", /expected i32, found u32/],
  ["mixed comparison", "return j < i;", /expected u32, found i32/],
  ["logical results are i32", "let x: u32 = j && 1;", /expected u32, found i32/],
  ["typed call", "helper(i);", /expected u32, found i32/],
  ["bad pointer element type", "let x: *bool = p;", /unsupported type/],
  ["unknown cast type", "return j as constructor;", /unsupported type/],
  ["deep casts", "return i" + " as i32".repeat(260) + ";", /depth limit/],
  ["deep indexing", "unsafe { return " + "p[".repeat(260) + "0" + "]".repeat(260) + "; }", /nesting limit/],
] as const) {
  test("rejects " + name, () => {
    const source = `fn bad(p: *u16, i: i32, j: u32) -> i32 {\n  ${body}\n  return 0; } extern fn helper(x: u32) -> i32;` + main;
    assert.throws(() => check(source, "types.elyn"), (error: Error) => {
      assert.match(error.message, /types\.elyn:2:\d+:/);
      assert.match(error.message, reason);
      return true;
    });
  });
}
