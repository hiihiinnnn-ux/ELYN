# ELYN M1 language specification

Experimental language created by Ali Raed. M1 extends the M0 i32 language with
small functions and C interoperability. The original M0 conformance corpus is
unchanged. This specification defines the rules used by the M1 examples.

```ebnf
program        = function, { function }, EOF ;
function       = [ "export" ], signature, body | "extern", signature, ";" ;
signature      = "fn", identifier, "(", [ parameters ], ")", "->", "i32" ;
parameters     = parameter, { ",", parameter } ;
parameter      = identifier, ":", "i32" ;
body           = "{", { statement }, "}" ;
statement      = declaration | return ;
declaration    = "let", identifier, ":", "i32", "=", expression, ";" ;
return         = "return", expression, ";" ;
expression     = product, { ("+" | "-"), product } ;
product        = unary, { "*", unary } ;
unary          = "-", unary | primary ;
primary        = integer | identifier | call | "(", expression, ")" ;
call           = identifier, "(", [ arguments ], ")" ;
arguments      = expression, { ",", expression } ;
identifier     = (letter | "_"), { letter | digit | "_" } ;
integer        = digit, { digit } ;
letter         = "A".."Z" | "a".."z" ;
digit          = "0".."9" ;
```

Spaces, tabs, LF, CRLF and CR separate tokens. Identifiers are case sensitive
ASCII. `fn`, `let` and `return` are reserved keywords. `extern` and `export`
are contextual declaration modifiers, so existing M0 locals with those names
remain valid. `main` and `i32` are contextual names. Commas separate parameters/arguments;
trailing commas are not accepted. Comments, strings, floats, hexadecimal
literals, digit separators, division, casts, nested blocks/functions, control
flow, function values, variadic parameters and expression statements remain
unsupported. The whole file must match the grammar; semicolons are required.

Every translation unit still requires exactly one defined `fn main() -> i32`,
with zero parameters. It is an ordinary callable ELYN function within the unit
and implicitly exports `elyn_main` for the C harness, as in M0. `export fn main`
is accepted as a redundant explicit export. `extern fn main` is rejected.
Even an object intended mainly for C callers includes a defined ELYN main;
there is no separate library-only compilation mode in M1.

All function signatures are collected before bodies are checked. Definitions,
exports and extern declarations share one module-wide function namespace, so
calls may refer forward to definitions or extern declarations. A name must
have exactly one declaration: repeated identical extern declarations, duplicate
definitions, and extern/definition combinations are all rejected. Conflicting
parameter or return types/arity are errors rather than overloads. Externs have
a semicolon and no body; exports require a body. Every definition must return
an i32 value, and statements following a return are rejected.

Each definition has its own value scope. Its immutable i32 parameters are
visible throughout that body; `let` bindings become visible after their
initializer. Parameters cannot repeat, bindings cannot redeclare parameters or
previous bindings, and a binding is not visible in its own initializer. Names
may be reused in different functions. Function names and value names are
separate namespaces: `f` refers to a local/parameter, while `f(...)` refers to
a declared function, even if a local has the same name. Functions are not
first-class values, and local values cannot be called. All argument expressions
are checked and must be i32; there are no implicit conversions or non-i32 value
types. Calls require exactly the declared number of arguments.

`i32` is a 32-bit two's-complement integer in [-2147483648, 2147483647]. Decimal
literal text is parsed with bigint, never JavaScript number, and reduced modulo
2^32. Leading zeroes remain decimal. Thus `4294967296` is zero,
`9007199254740993` is one, and `-2147483648` is accepted via unary negation.
Every add/subtract/multiply/negation wraps modulo 2^32, including inside
functions and around calls; LLVM instructions have no `nsw`/`nuw` flags. Unary
minus binds most tightly, then `*`, then left-associative `+` and `-`.
Parentheses override precedence. Calls are primary expressions and may nest.

Statements execute in source order. A binary expression evaluates its left
operand fully before its right operand. A call evaluates arguments fully from
left to right, then invokes its callee. Each initializer is evaluated once,
including when the binding is unused. Foreign calls may have side effects;
optimization must preserve these sequencing rules. The compiler makes no
purity assumptions about extern declarations.

Recursion is rejected in M1. After resolving calls in all bodies, the compiler
rejects every cycle in the ELYN-defined call graph, including direct recursion,
mutual recursion, and cycles in unused helpers. There is no control flow or
base-case construct yet. Externs are opaque leaves for this analysis: C
callbacks/re-entry can create cycles the compiler cannot see. C providers are
responsible for their own behavior; M1 does not promise to detect or make such
foreign recursion safe.

All calls and definitions use the selected target's C calling convention (`ccc`)
with i32 parameters and an i32 result, equivalent to C `int32_t`.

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
immutable scopes and the recursion ban are identical for both targets.
See the exact [K0 contract](kernel-foundation.md). Pointers, memory access,
inline assembly and special kernel syntax are not added by this target.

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
calls, with source diagnostics rather than host stack failures. Call-graph
cycle analysis uses an iterative traversal and is not host-recursive.

Pointers, allocation, structs, memory/atomic semantics, assembly contracts,
freestanding targets, boot images and editor integration remain later work.
