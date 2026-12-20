# M1 acceptance examples

ELYN is experimental, created by Ali Raed. These programs follow the exact
[language and ABI specification](../../docs/language.md): all functions use i32,
exports become `elyn_NAME`, externs use exact C names, private functions have
internal linkage, calls evaluate left to right, and defined recursion is
rejected. Every translation unit includes a defined zero-argument main.

| Acceptance | Source | C side | Result at O0 and O2 |
| --- | --- | --- | --- |
| ELYN calls another ELYN function (forward reference) | [elyn-call.elyn](elyn-call.elyn) | [harness.c](harness.c) calls `elyn_main()` | `42` |
| C calls an exported ELYN function | [exported.elyn](exported.elyn) | [export-harness.c](export-harness.c) calls `int32_t elyn_add(int32_t, int32_t)` | `42` |
| ELYN calls a C helper supplied at link time | [c-helper.elyn](c-helper.elyn) | [c-helper.c](c-helper.c) supplies `int32_t c_add_two(int32_t)`; [harness.c](harness.c) supplies process main | `42` |
| Nested calls with i32 overflow | [nested-wrapping.elyn](nested-wrapping.elyn) | [harness.c](harness.c) calls `elyn_main()` | `42` |

The nested example wraps `2147483647 + 1` to -2147483648, then wraps its sum
with -2147483606 to 42. The exported example's ELYN main returns zero; its C
process main deliberately calls `elyn_add(20, 22)` instead, proving that export.
C declarations use `int32_t` and `PRId32` rather than process exit codes.

Run setup from the repository root, not from this example directory.
Windows x64 PowerShell (requires C++ build tools/Windows SDK):

```powershell
npm.cmd ci --ignore-scripts
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-llvm.ps1
npm.cmd run build
$env:ELYN_LLVM_BIN = (Resolve-Path '.tools/clang+llvm-21.1.8-x86_64-pc-windows-msvc/bin').Path
```

Ubuntu 24.04 x64 (requires host C development headers/linker):

```sh
npm ci --ignore-scripts
bash scripts/setup-llvm.sh
npm run build
export ELYN_LLVM_BIN="$PWD/.tools/llvm-21.1.8-linux-x64/bin"
```

These exact per-example commands work on either configured host. Every command
builds, verifies, links and executes **both O0 and O2**. No toolchain-global PATH
change or Node runtime is needed by the generated executable.

```text
python conformance/m1/run.py --compiler node dist/cli/main.js --manifest examples/m1/manifest.json --case elyn-call --artifacts build/m1-examples --report build/elyn-call.json
python conformance/m1/run.py --compiler node dist/cli/main.js --manifest examples/m1/manifest.json --case c-calls-export --artifacts build/m1-examples --report build/c-calls-export.json
python conformance/m1/run.py --compiler node dist/cli/main.js --manifest examples/m1/manifest.json --case elyn-calls-c --artifacts build/m1-examples --report build/elyn-calls-c.json
python conformance/m1/run.py --compiler node dist/cli/main.js --manifest examples/m1/manifest.json --case nested-wrapping --artifacts build/m1-examples --report build/nested-wrapping.json
```

Each successful command reports `1/1 passed (M1 mode=native)` and records
`O0 output: 42` and `O2 output: 42`. To run all four with one command:

```text
npm run examples:m1
```

Artifacts are retained at `build/m1-examples/CASE/`: `program.ll`, verified
`program.bc`, the CLI's `cli.o`, and `O0/`/`O2/` bitcode, native objects and
`program.exe` (Windows) or `program` (Linux). For example, the C-export binary is
`build/m1-examples/c-calls-export/O2/program.exe` on Windows and
`build/m1-examples/c-calls-export/O2/program` on Linux. Reports retain the mode,
actual output at each level, and failures. CI artifacts retain all four sets.

The runner invokes the real CLI for LLVM and object output, `llvm-as`,
`opt -passes=verify`, `opt -passes=default<O0>`/`default<O2>`, `llc -O=0`/`-O=2`,
and Clang with the corresponding C harness/provider at `-O0`/`-O2`. It checks
exact defined/undefined object symbols before linking, then executes with an
empty PATH and compares exact signed output plus newline. It imports no
compiler internals or arithmetic evaluator.

For a host whose policy blocks unsigned native executables, append
`--mode codegen` to a per-example command for explicitly limited verification
and linking. That mode never reports execution. Missing providers, tool errors,
blocked execution, timeouts or incorrect output cause a nonzero status. The
original development machine's policy is not modified; hosted CI supplies
independent native acceptance evidence in [verification](../../docs/m1-verification.md).
