# ELYN M4 language specification

Experimental language created by Ali Raed. M4 adds hosted console output.
M3 introduced unsigned integers, explicit
integer conversions and typed pointers. The [K2 allocator](page-allocator.md)
uses these features on freestanding i686.

```ebnf
program        = function, { function }, EOF ;
function       = [ "export" ], signature, body | "extern", signature, ";" ;
signature      = "fn", identifier, "(", [ parameters ], ")", "->", type ;
parameters     = parameter, { ",", parameter } ;
parameter      = identifier, ":", type ;
type           = [ "*" ], integerType ;
integerType    = "i32" | "u8" | "u16" | "u32" | "u64" ;
body           = "{", { statement }, "}" ;
statement      = declaration | assignment | return | conditional | loop | call, ";"
               | "unsafe", body | indexed, "=", expression, ";" | output ;
output         = "println", "(", (text | expression), ")", ";" ;
text           = JSON string literal containing Unicode scalar values ;
declaration    = ("let" | "var"), identifier, ":", type, "=", expression, ";" ;
assignment     = identifier, "=", expression, ";" ;
conditional    = "if", "(", expression, ")", body, [ "else", body ] ;
loop           = "while", "(", expression, ")", body ;
return         = "return", expression, ";" ;
expression     = conjunction, { "||", conjunction } ;
conjunction    = bitOr, { "&&", bitOr } ;
bitOr          = bitXor, { "|", bitXor } ;
bitXor         = bitAnd, { "^", bitAnd } ;
bitAnd         = equality, { "&", equality } ;
equality       = relation, { ("==" | "!="), relation } ;
relation       = shift, { ("<" | "<=" | ">" | ">="), shift } ;
shift          = sum, { ("<<" | ">>" | ">>>"), sum } ;
sum            = product, { ("+" | "-"), product } ;
product        = conversion, { "*", conversion } ;
conversion     = unary, { "as", integerType } ;
unary          = ("-" | "~" | "!"), unary | primary ;
primary        = integer | identifier | indexed | call | "(", expression, ")" ;
indexed        = identifier, "[", expression, "]" ;
call           = identifier, "(", [ arguments ], ")" ;
arguments      = expression, { ",", expression } ;
identifier     = (letter | "_"), { letter | digit | "_" } ;
integer        = digit, { digit } | ("0x" | "0X"), hexDigit, { hexDigit } ;
hexDigit       = digit | "a".."f" | "A".."F" ;
letter         = "A".."Z" | "a".."z" ;
digit          = "0".."9" ;
```

Spaces, tabs, LF, CRLF and CR separate tokens. Identifiers are case sensitive
ASCII. `fn`, `let` and `return` are reserved keywords. `extern` and `export`
are contextual declaration modifiers, so existing M0 locals with those names
remain valid. `main`, type names, `as`, `unsafe`, `if`, `else`, `while` and `var` are contextual.
At statement start, `if (...)` and `while (...)` introduce control flow.
A function with either name can still be called inside an expression.
`//` comments run to the next CR, LF or end of file. Multi-character
operators use the longest match. Blocks require braces. Only a direct call
may stand alone with its result discarded. Trailing commas, block comments,
general string values, floats, digit separators, division, bare blocks, nested
functions, function values and variadic parameters remain unsupported.

Every translation unit still requires exactly one defined `fn main() -> i32`,
with zero parameters. It is an ordinary callable ELYN function within the unit
and implicitly exports `elyn_main` for the C harness, as in M0. `export fn main`
is accepted as a redundant explicit export. `extern fn main` is rejected.
Even an object intended mainly for C callers includes a defined ELYN main;
there is no separate library-only compilation mode.

All function signatures are collected before bodies are checked. Definitions,
exports and extern declarations share one module-wide function namespace, so
calls may refer forward to definitions or extern declarations. A name must
have exactly one declaration: repeated identical extern declarations, duplicate
definitions, and extern/definition combinations are all rejected. Conflicting
parameter or return types/arity are errors rather than overloads. Externs have
a semicolon and no body; exports require a body. Every definition must return
its declared type on every path. An `if` closes the path only when both arms
return. The checker assumes a loop can execute zero times, even with a
constant condition. Statements after a guaranteed return are unreachable
and rejected. Both branches and all operands are always checked.

Each definition has its own value scope. Its immutable parameters are
visible throughout that body. Every `let` and `var` needs an initializer
and becomes visible only after it finishes. Only `var` can be assigned.
Assignment is a statement, and reading a variable into a `let` takes a
snapshot. Each branch, unsafe block and loop body has its own scope. A name cannot hide
an active binding or parameter, but sibling blocks can reuse names. Each
loop iteration runs its initializers again. Assignments to outer variables
survive block exit. Function names and value names are
separate namespaces: `f` refers to a local/parameter, while `f(...)` refers to
a declared function, even if a local has the same name. Functions are not
first-class values, and local values cannot be called. Calls require exactly the declared number of arguments.
Initializers, arguments, assignments, stores and returns must have the
declared type. There are no implicit conversions between typed values.

## Integer semantics

`i32` is a 32-bit two's-complement integer in [-2147483648, 2147483647]. Decimal
and hexadecimal integer text is parsed with bigint and reduced modulo
2^32. Leading zeroes remain decimal. Thus `4294967296` is zero,
`9007199254740993` is one, and `-2147483648` is accepted via unary negation.
`u8`, `u16`, `u32` and `u64` have ranges 0 through 2^N − 1.
A bare literal or literal-only arithmetic takes its type from a typed operand
on either side, otherwise from an expected integer type, otherwise `i32`.
Each comparison infers its operand type separately from its result. For
example, `let n: u64 = 0x100000000;` and `1 < n` use 64-bit operands.
Unsigned literals must fit, so `let n: u8 = 256;` fails. The minus sign is
a unary operator, so `let n: u8 = -1;` wraps to 255.

Binary arithmetic, comparisons, bit operations and shifts require operands
of the same integer type. Addition, subtraction, multiplication and negation
wrap modulo 2^N. LLVM arithmetic omits `nsw` and `nuw`. Bitwise operators
work on all N bits. Shift counts are masked with N − 1. Left shifts discard
high bits. `>>` sign-fills on `i32` and zero-fills on unsigned types.
`>>>` always zero-fills. Ordering is signed on `i32` and unsigned elsewhere.
For example, `-1 >>> 31` yields 1, `-1 >> 31` yields -1 and `42 << 32` yields
42. Equality binds more tightly than bitwise AND, so write
`(flags & 0x40) != 0` to test a flag.

The grammar gives precedence. Binary operators and casts associate left,
unary operators nest from the right and parentheses override precedence.
`as` converts between integers. Narrowing discards high bits, conversion at
equal width preserves bits, and widening extends the sign of `i32` or fills
with zeros for unsigned sources. A bare literal directly before `as` is
checked at the destination width. Otherwise the operand is evaluated with its
own type first. To truncate 256 to a byte, use `256 as u32 as u8`.

Conditions and logical operands accept any integer width independently.
Zero means false and every other integer means true. Comparisons,
`!`, `&&` and `||` return exactly 0 or 1 as i32. `&&` skips its right operand
when the left is zero. `||` skips it when the left is nonzero. Only the
selected `if` arm executes. A `while` checks its condition before each
iteration. There is no implicit iteration bound, break or continue.

## Typed memory

`*T` is a native pointer to one integer element type T. Pointers can be
received from C, passed, returned, copied and reassigned through `var`.
Only a named pointer binding can be indexed. `unsafe { ... }` permits
indexed reads and writes in that lexical scope, including nested branches
and loops. It does not grant access inside called functions. A guaranteed
return in the block also terminates the enclosing path. A `let` or parameter
freezes the pointer binding. Its pointee can still be written.

`p[i]` requires a `u32` element index, scaled by the byte width of T.
A store evaluates the base and index once before the value. Reads and
writes are volatile, native-endian and permit unaligned addresses on the
supported x86 targets. An access may use multiple machine instructions.
There is no atomicity, synchronization, ordering fence or device protocol.
Ordinary local variable access remains nonvolatile.

The provider must supply live storage. The caller must establish a non-null
base, a non-wrapping address within that storage, sufficient accessible bytes
and permission for the access. Invalid accesses have undefined behavior.
There are no runtime bounds, ownership or lifetime checks. Pointer casts,
address literals, null literals, pointer arithmetic, comparisons, nested
pointer types and implicit pointer truth tests are unsupported.

## Hosted output

`println("Hello");` emits the UTF-8 text and a newline. A double-quoted
literal uses JSON escapes and must be on one source line. Embedded zero bytes
are preserved. Text is accepted only in this position. `println(expression);`
evaluates one integer expression once and prints its signed or unsigned
decimal value followed by a newline. Pointers are rejected. This statement
has no return value. An explicit function declaration named `println`
retains the ordinary call semantics throughout the file.

Checking is target-independent. Emission rejects this statement on
`i686-none-elf`. A hosted object using output calls only the hooks it needs,
with C signatures `void __elyn_print_text(const char *, uint32_t)` (byte
count), `void __elyn_print_i32(int32_t)` and `void __elyn_print_u64(uint64_t)`.
Narrow unsigned arguments are zero-extended. The [host driver](../compiler/hosted.ts)
supplies these hooks for `run` and `build --emit exe`. Object consumers
provide their own definitions. Programs without output retain the existing
ABI and require none of these hooks. See [console behavior](vscode.md).

## Evaluation and linkage

Statements execute in source order. A binary expression evaluates its left
operand fully before its right operand. A call evaluates arguments fully from
left to right, then invokes its callee. Each reached declaration evaluates its initializer once,
including when the binding is unused. Foreign calls may have side effects;
optimization must preserve these sequencing rules. The compiler makes no
purity assumptions about extern declarations.

Recursion remains rejected. After resolving calls in all bodies, the compiler
rejects every cycle in the ELYN-defined call graph, including direct recursion,
mutual recursion, and cycles in unused helpers or skipped branches. Externs
are opaque leaves for this analysis. C callbacks can create cycles the
compiler cannot see. C providers are
responsible for their own behavior. ELYN does not detect or make such
foreign recursion safe.

All calls and definitions use the selected target's C calling convention (`ccc`)
with `i32` mapped to C `int32_t`, `uN` to `uintN_t` and `*T` to the matching
C pointer. Host pointers are 64 bits on the supported x64 hosts, and 32 bits
on i686. Narrow unsigned inputs and results use LLVM `zeroext` on Linux x64
and i686 ELF. Windows x64 uses plain `i8` and `i16` at the C boundary.

| ELYN declaration | Linker symbol | Visibility |
| --- | --- | --- |
| `fn main() -> i32 { ... }` | `elyn_main` | External C ABI entry supplied by ELYN |
| `fn add(a: i32, b: i32) -> i32 { ... }` | `__elyn_fn_add` | LLVM internal linkage, private to this object |
| `export fn add(a: i32, b: i32) -> i32 { ... }` | `elyn_add` | External C ABI definition callable from C |
| `extern fn c_add(a: i32, b: i32) -> i32;` | `c_add` | External C ABI declaration supplied at link time |

Function/extern source names beginning `elyn_` or `__elyn_` are reserved for
compiler-generated symbols and rejected, including `extern fn elyn_main`.
Together with the single function namespace this prevents symbol collisions.
Local/parameter names do not occupy linker namespaces. No custom symbol alias,
overloading, module mangling or platform DLL export-table generation exists.
`export` here means an externally linkable object symbol, not a shared-library
packager. Hosted targets tested in CI are Windows x64 and Linux x64.

The optional build flag `--target host|i686-none-elf` changes object/ABI
selection, not this grammar. `host` is the default and preserves M0/M1 output.
The experimental K0 target `i686-none-elf` uses 32-bit little-endian x86 C ABI,
LLVM triple `i686-unknown-none-elf`, static relocation, no MMX/SSE/x87 and a
non-unwinding contract. Every foreign provider for this target must follow
that ABI and must not throw/unwind. It has no hosted CRT; a bootable image
requires startup/hardware hooks and a linker script outside ELYN syntax.
`check` accepts no target option. Arithmetic, symbol naming, evaluation order,
scope rules and the recursion ban are identical for both targets.
See the original [K0 contract](kernel-foundation.md). Both targets use the
same pointer syntax. Assembly remains in separate files.

C code must declare the matching prototype and provide every foreign symbol
actually referenced by the final object. The compiler validates declarations,
not the truth of a C implementation; a missing provider is a linker error.
C++ providers need `extern "C"` linkage. C signed overflow is not made wrapping
by ELYN: C helpers must follow their own language rules. Exports have no hidden
runtime/context arguments and generated programs need no Node.js or JavaScript
engine. A separate C harness supplies the operating-system process `main` and
prints signed results with `PRId32`.

Diagnostics remain `filename:line:column: error: message`, with one-based
positions, one column per tab, and CRLF counted as one newline. The first
source error is reported. Parser errors point to the unexpected token/EOF;
semantic errors point to the offending name, type, argument/call or statement.
Operational I/O/tool/link failures have operation/path errors and nonzero exit
codes. Expression nesting and AST depth are limited to 256, including nested
calls. Control-flow blocks may nest 128 levels below the function body. Call-graph
cycle analysis uses an iterative traversal and is not host-recursive.

Struct layout, atomic operations, a general heap and inline assembly remain
future work. The [K2 allocator](page-allocator.md) manages physical frames
in the experimental guest.
