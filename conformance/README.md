# ELYN M0 conformance suite

Independent, black-box acceptance checks for ELYN, created by Ali Raed.
This directory complements the TypeScript compiler milestone without importing
its parser, type checker, constant evaluator, or LLVM emitter.

## Status and scope

There are **38 language cases**: 22 valid programs with fixed signed `i32`
results, and 16 invalid programs requiring rejection with a source location.
These counts describe the corpus, not a compiler pass result.

The runner's own 15 tests use an intentionally fake compiler and verifier.
Two tests compile a small C object to exercise the native execution pipeline.
Passing these tests verifies the runner; it does **not** establish that ELYN
compiles programs or that LLVM has verified ELYN output.

The M0 compiler is now available in this repository. All **38 cases passed in
native mode** against the real compiler with LLVM 21.1.8 on Ubuntu 24.04 x64:
[hosted verification](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50647075691).
The separate 15 runner self-tests also passed. This does not certify any kernel
or freestanding target.

## Requirements

- Python 3.10 or later; no Python packages are needed.
- A built ELYN compiler implementing the M0 CLI below.
- For `native` mode: a compatible `llvm-as`, a C compiler/linker, and a
  host capable of executing the compiler's generated native object code.
- The initial native harness targets a hosted Linux environment. This suite
  does not boot a kernel or certify any freestanding target.

Run the runner self-tests from the repository root:

```sh
python3 -m unittest discover -s conformance/tests -v
```

The separate `Conformance runner self-tests` workflow runs this command. It
does not assume the compiler package layout or modify the compiler's CI job.

## Run against a compiler

For an installed CLI named `elyn`:

```sh
python3 conformance/run.py --compiler elyn --mode check
python3 conformance/run.py --compiler elyn --report conformance/report-native.json
```

For a compiler launched through Node.js, replace `path/to/built-cli.js` with
the actual JavaScript entry point produced by the M0 build:

```sh
python3 conformance/run.py --compiler node path/to/built-cli.js --mode check
python3 conformance/run.py --compiler node path/to/built-cli.js --llvm-as llvm-as-18 --cc clang-18
```

For the actual M0 compiler and its pinned Linux toolchain, after following
[toolchain setup](../docs/toolchain.md):

```sh
python3 conformance/run.py --compiler node dist/cli/main.js --mode check
python3 conformance/run.py --compiler node dist/cli/main.js \
  --llvm-as "$ELYN_LLVM_BIN/llvm-as" --cc "$ELYN_LLVM_BIN/clang" \
  --report build/conformance-native.json
```

Use the LLVM version verified by the compiler project; the versioned commands
above illustrate how to select tools, not an assertion of installed versions.
Paths containing spaces work when individually shell-quoted. The runner
passes command arguments directly to subprocesses without a shell.

To investigate one case:

```sh
python3 conformance/run.py --compiler elyn --case multiply-precision
```

`--case` may be repeated. An unknown case is a configuration error; it never
produces a misleading zero-case success. `--timeout` limits each subprocess
(15 seconds by default). JSON reports retain the selected mode, commands,
case results and failure details. Reports are ignored by Git.

| Mode | Valid program | Invalid program |
| --- | --- | --- |
| `check` | Compiler accepts it; semantics are not measured | Compiler rejects it and reports filename, line and column |
| `native` (default) | Accept, emit LLVM IR, verify IR, emit object, link C harness, execute, compare exact signed output | Same rejection check |

Native mode uses this command contract:

```text
elyn check SOURCE
elyn build SOURCE --emit llvm -o OUTPUT.ll
elyn build SOURCE --emit obj -o OUTPUT.o
llvm-as OUTPUT.ll -o OUTPUT.bc
cc HARNESS.c OUTPUT.o -o EXECUTABLE
```

The compiler exports `int32_t elyn_main(void)` through the C ABI. The harness
prints the return value with `PRId32`, allowing negative and large values to
be compared without truncating them to a process exit status. Temporary
artifacts are removed after each case.

Exit status is `0` when all selected cases pass, `1` for conformance failures,
and `2` for configuration/report errors. Missing tools, timeouts, signals,
missing artifacts, LLVM verification failures, link errors and incorrect
output are failures, never successful skips.

## What the cases cover

| Area | Representative cases |
| --- | --- |
| Entry and signed return values | `answer`, `zero`, `negative`, `max-i32`, `wide-signed-output` |
| Precedence and grouping | `precedence`, `parentheses`, `left-associativity` |
| Unary arithmetic | `unary-product`, `unary-group`, `double-negation` |
| Name resolution | `bindings`, `binding-snapshot`, `identifier-boundaries` |
| Wrapping `i32` arithmetic | `wrap-add`, `wrap-subtract`, `wrap-multiply`, `wrap-negate-min`, `intermediate-wrap` |
| Precision beyond JavaScript's safe integer range | `multiply-precision`: `2147483647 * 2147483647` must produce `1` |
| Invalid names and bindings | `undefined-name`, `use-before-declaration`, `duplicate-binding`, `self-reference` |
| Types and returns | `wrong-local-type`, `wrong-return-type`, `missing-return`, `string-as-i32` |
| Invalid and unsupported syntax | Missing delimiters/expressions, unknown characters, calls and trailing tokens |

Expected results are explicit corpus data in `manifest.json`; the runner
does not recalculate them with the compiler's own arithmetic implementation.
The minimum `i32` is constructed as `-2147483647 - 1` to avoid prescribing how
the lexer handles the positive magnitude of a direct `-2147483648` literal.

These tests adopt the M0 proposal: one `main`, explicit `i32` annotations,
semicolon-terminated statements, `+`, `-`, `*`, wrapping arithmetic, and
ordinary local name resolution. A specification change should be reviewed
alongside any corresponding corpus change. Unsupported future features such
as pointers, allocation, atomics, structs and interrupts are outside this suite.

## Integration with the compiler branch

1. Merge or cherry-pick this suite alongside the M0 implementation.
2. Build the real compiler with its documented package commands.
3. Run both `check` and `native` modes with the verified toolchain.
4. Investigate failures and record the actual JSON report before making
   compatibility claims. Runner self-tests alone are insufficient.

The suite writes only beneath its temporary directories and the explicitly
requested report path. It does not edit compiler source, package configuration,
or existing milestone documentation.
