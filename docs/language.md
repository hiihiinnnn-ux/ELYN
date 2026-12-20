# ELYN M0 language specification

Experimental language created by Ali Raed. This document specifies only M0.

```ebnf
program        = "fn", "main", "(", ")", "->", "i32", "{", { statement }, "}", EOF ;
statement      = declaration | return ;
declaration    = "let", identifier, ":", "i32", "=", expression, ";" ;
return         = "return", expression, ";" ;
expression     = product, { ("+" | "-"), product } ;
product        = unary, { "*", unary } ;
unary          = "-", unary | primary ;
primary        = integer | identifier | "(", expression, ")" ;
identifier     = (letter | "_"), { letter | digit | "_" } ;
integer        = digit, { digit } ;
letter         = "A".."Z" | "a".."z" ;
digit          = "0".."9" ;
```

Spaces, tabs, LF, CRLF and CR separate tokens; newlines are otherwise
insignificant. Identifiers are case sensitive, ASCII, and cannot be the reserved
keywords `fn`, `let`, or `return`. `main` and `i32` are contextual names.
Comments, strings, floats, hexadecimal literals, digit separators, division,
calls, arguments, extra functions, control flow and nested blocks are unsupported
and rejected. Semicolons are required. The entire input must match the grammar.

There is exactly one function, `fn main() -> i32`. It has no arguments and must
end with a return value. A statement after a return is an error. Every local has
an explicit `i32` annotation and an initializer. Names have one function scope,
must be declared before use, and cannot be redeclared or reassigned. A local
is not visible inside its own initializer. `let` values are immutable in M0.
All expressions have type `i32`; no implicit conversions exist.

`i32` is a 32-bit two's-complement integer with values from -2147483648 through
2147483647. A decimal literal denotes a nonnegative mathematical integer of any
size, then reduces modulo 2^32 to `i32`. Thus `4294967296` is zero and
`9007199254740993` is one. Leading zeroes are decimal. Negative syntax is unary
minus, so `-2147483648` is accepted. The compiler parses with `bigint` and never
rounds integer text through JavaScript `number`.

Every add, subtract, multiply and unary negation wraps modulo 2^32, then is
interpreted as signed. For example, `2147483647 + 1` is -2147483648,
`65536 * 65536` is zero, and `-(-2147483648)` is -2147483648. Overflow is defined
and never a trap or undefined behavior. LLVM arithmetic carries no `nsw`/`nuw`
flags. Unary minus binds most tightly, then `*`, then `+` and `-`. Binary
operators at the same level associate to the left; evaluation emits the left
operand before the right operand. Parentheses override precedence.

The function exports the symbol `elyn_main` with the host's C calling
convention, equivalent to `extern int32_t elyn_main(void);`. It is not an OS
process entry point. A C harness supplies the process `main`, prints the result
using `PRId32`, and returns zero; negative ELYN values are printed as signed
values rather than represented as process exit codes.

Diagnostics use `filename:line:column: error: message`, with one-based lines
and columns. A tab counts as one column. CRLF counts as one newline. Unsupported
characters point to the character; parser errors point to the unexpected token
or EOF; semantic errors point to the offending type, name or statement. M0
reports the first error. Operational errors (I/O, missing tools, LLVM failures)
report their operation/path rather than a fictional source location.

M0 limits expression nesting and AST depth to 256 and reports a source diagnostic
when either is exceeded. This bounds recursive parsing, analysis and emission.
