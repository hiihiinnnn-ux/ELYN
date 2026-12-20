# M1 verification

ELYN is experimental, created by Ali Raed. This branch implements the bounded
M1 function/C interoperability milestone. **Native M1 acceptance passed on both
Windows x64 and Linux x64 in GitHub Actions on 2026-12-20.**

Verified main commit: [`94aac95c613883fe164abf10a068bdcb5f9c79f1`](https://github.com/hiihiinnnn-ux/ELYN/commit/94aac95c613883fe164abf10a068bdcb5f9c79f1), which merged [M1 PR #5](https://github.com/hiihiinnnn-ux/ELYN/pull/5).
The [complete post-merge hosted run](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50674325254)
and [independent M0 runner check](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50674325268)
finished successfully. The pinned toolchain remains Node 26.13.0, npm 12.2.1,
TypeScript 5.9.3 and LLVM 21.1.8.

| Hosted verification | Windows 2025 x64 | Ubuntu 24.04 x64 |
| --- | --- | --- |
| Locked install, strict build, toolchain pins | Passed | Passed |
| Complete Node compiler/CLI/LLVM/native suite | **138 passed, 0 failed, 0 skipped** | **138 passed, 0 failed, 0 skipped** |
| Independent M1 cases (19 valid, 23 invalid) | **42/42 passed, native mode** | **42/42 passed, native mode** |
| Four public examples | **4/4 passed; every O0/O2 output `42`** | **4/4 passed; every O0/O2 output `42`** |
| M1 runner self-tests | **11 passed** | **11 passed** |
| Unchanged M0 corpus | Existing Linux gate retained | **38/38 passed, native mode** |
| Original M0 runner self-tests | Existing Linux gate retained | **15 passed** |

Direct job logs: [Windows](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50674325254/job/156365296575),
[Linux](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50674325254/job/156365296884).
All valid M1 programs and examples execute at both O0 and O2, including matching
LLVM optimization, backend optimization and C harness/provider optimization.

M1 also incorporates upstream main commit
`f9ee8c03e6366b7455e3f303dbd1a30268a8664f`, preserving its Windows tutorials,
VS Code tasks, CLI version test and installer/portable-package work. The
additional upstream [Windows package validation](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50673921084)
passed portable/native execution, installer/uninstall and user-PATH checks.
Release publishing is not performed by this PR. The original 38 source cases,
manifest, runner and runner self-tests are unchanged. All M0 Node tests remain;
three former syntax rejections now assert entry-arity, duplicate-entry and
recursive-call errors on the same invalid sources, and the AST shape assertion
accesses the new module function list.

| Local check on Windows x64 | Actual result |
| --- | --- |
| Strict TypeScript build | Passed |
| Compiler/CLI/function tests | 92 passed, 0 failed, 0 skipped |
| LLVM/codegen/link tests | 22 passed, 0 failed, 0 skipped |
| Unchanged M0 corpus, check mode | 38/38 passed |
| Independent M1 corpus, check mode | 42/42 passed |
| Independent M1 corpus, codegen/link mode | 42/42 passed at O0/O2 |
| Four examples, codegen/link mode | 4/4 passed at O0/O2 |
| M1 runner self-tests | 11 passed |
| Hosted Windows/Linux native suite and examples | Passed; see hosted evidence above |

Local codegen modes verify and link artifacts but do not execute them. The
original machine's Windows Application Control restrictions are not changed.
Complete native acceptance was established independently on permitted hosted
Windows and Linux x64 runners, including O0/O2 for every M1 example.

The hosted workflow retains every existing M0 test, executes all Node tests,
and runs the M1 corpus (19 valid and 23 invalid programs) through the real CLI.
Each valid source is LLVM-verified, emitted through the object CLI, optimized,
verified again, lowered at O0/O2, inspected for exact public/import symbols,
linked with the C harness/providers, then executed with an empty PATH. Expected
outputs are fixed corpus data. Invalid cases require source-located errors.
The Python runner does not import compiler internals or use its evaluator.
Runner self-tests are counted separately from compiler acceptance.

Acceptance is demonstrated by four complete programs in
[examples/m1](../examples/m1/README.md):

| Case | What it proves | Expected O0/O2 output |
| --- | --- | --- |
| `elyn-call` | ELYN calls a forward-declared ELYN helper | `42` plus newline |
| `c-calls-export` | C calls `elyn_add`, not ELYN main | `42` plus newline |
| `elyn-calls-c` | An `extern fn` resolves to a C helper at link time | `42` plus newline |
| `nested-wrapping` | Nested calls preserve wrapping i32 arithmetic | `42` plus newline |

The independent corpus additionally tests eight-argument C calls in both
directions, signed C round trips, exported ELYN calling C, private symbols,
separate value/function scopes, unused initializer effects, and observable
left-to-right ordering using a C trace that must equal 1234 at both levels.
Defined recursion is rejected, including unused mutual cycles; a 4000-function
acyclic graph is checked without recursive host traversal.

Reproduction commands are in the [per-example guide](../examples/m1/README.md).
Full commands after [toolchain setup](toolchain.md):

```text
npm run verify
npm run test:m1
npm run examples:m1
python -m unittest discover -s conformance/m1/tests -v
```

Native execution, link failures and missing tools remain nonzero failures;
there are no successful native skips. JSON evidence records mode and actual
per-level output. CI retains reports and example IR, bitcode, objects and
executables for 14 days in platform/commit-specific artifacts.

Remaining limits: i32 only, one source module per compilation, a required
zero-argument defined main, no overloads/variadics/function values, no recursive
ELYN call cycles, no custom C symbol aliases or shared-library export tables.
C providers must honor their prototypes and C's own overflow/memory rules;
foreign callbacks can create recursion the compiler cannot detect. macOS,
other architectures, pointers, allocation, structs, freestanding execution,
kernels and editor integration remain outside this milestone.
