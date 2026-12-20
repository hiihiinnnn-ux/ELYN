# M0 implementation and verification

ELYN is experimental, created by Ali Raed. Verification was performed on
Windows x64 on 2026-12-20 using the exact versions in `toolchain.lock.json`.
The implementation is present; **complete native acceptance remains blocked by
the host's Application Control policy**. No security policy was changed.

Actual checks:

| Check | Observed result |
| --- | --- |
| `npm ci --ignore-scripts` | Passed from the repository dependency lock; 3 development packages installed |
| Strict TypeScript build | Passed |
| `npm run toolchain:check` | Passed exact Node 26.13.0, npm 12.2.1, TypeScript 5.9.3, and six LLVM 21.1.8 tool checks |
| `npm run test:unit` | 47 passed, 0 failed, 0 skipped |
| `npm run test:codegen` | 20 passed, 0 failed, 0 skipped; every case verified, generated and linked at O0/O2 |
| Final `npm run verify` | **91 tests: 72 passed, 19 failed, 0 skipped; exit 1**. All 19 failures occurred while starting generated executables |
| CLI example native integration | Initial run passed and printed `42`; final run was blocked at executable startup |
| Standalone `build/answer.exe` manual launch | Blocked with “An Application Control policy has blocked this file” |
| GitHub Actions | Workflow added; not pushed or run remotely in this session |
| Linux/macOS/freestanding/QEMU | Not tested; no freestanding or boot capability implemented |

The first complete run contained 71 tests: 54 passed, 17 failed, 0 skipped.
All failures were generated executable startup errors/timeouts. Windows Code
Integrity events 3033 and 3077 corroborated the signing-policy blocks. Three
representative programs completed both native optimization levels (maximum i32,
minimum i32 and a very large decimal literal); the separate CLI object example
also executed and asserted `42`. Other programs are not classified as runtime
verified merely because they compiled or because one optimization level ran.

The final complete run contains 91 tests: 72 passed, 19 failed, 0 skipped. Its
compiler/CLI and codegen checks all passed. Native subtraction-overflow and
beyond-number-precision cases completed both optimization levels; other native
cases and the CLI example failed at executable startup. Execution acceptance
therefore remains incomplete and is sensitive to the host's signing policy.

The final suite also includes 20 separate codegen checks. Those verify every
representative source with `llvm-as` and `opt -passes=verify`, check LLVM's O2
constant result against an independently specified expected value, produce
native objects at O0/O2, inspect their headers and symbols, and link the C
harness. In particular, add/subtract/multiply/negation overflow and literals
beyond JavaScript number precision all pass these LLVM semantics checks.
They are codegen/link evidence, not a replacement for native execution.

The example's actual emitted IR is:

```llvm
; ELYN M0 - experimental native compiler by Ali Raed
define ccc i32 @elyn_main() {
entry:
  %v0 = mul i32 6, 7
  ret i32 %v0
}
```

Independent inspection of `build/answer.o` reported `COFF-x86-64`, a 64-bit
AMD64 machine header, external defined symbol `T elyn_main`, and no undefined
symbols. The executable's imports included `KERNEL32.dll`; no Node.js or
JavaScript-engine dependency was present. The harness supplies its C runtime.

Compiler/CLI tests cover precedence, parentheses, associativity, unary minus,
declaration order, duplicate/unknown/self-referencing names, unsupported types,
missing returns, unreachable statements, malformed syntax, unsupported syntax,
exact line/column tracking, bounded expression depth, option validation,
missing files/tools, real LLVM tool failure, output preservation and cleanup.
LLVM is also deliberately given invalid IR to ensure rejection is observed.

Local evidence is retained under the ignored `build/` directory:

- `verification.log`: final complete-suite output and tool versions.
- `verification.json`: machine-readable final counts and pinned toolchain.
- `verification-initial.log`: initial complete-suite output, including the passing native `42` integration.
- `unit-verification.log` and `codegen-verification.log`: independently passing component checks.
- `application-control.log`: matching Windows Code Integrity events.
- `answer.ll`, `answer.bc`, `answer.o`, `answer.exe`: independently compiled example artifacts.

Reproduce with the [setup commands](toolchain.md) and `npm run verify`. A green
complete run must come from a host whose policy permits these development
executables, such as the configured hosted CI environment. Missing/blocked
execution is neither silently skipped nor converted into success. Hosted CI
has not yet supplied that acceptance evidence.

The next release gate is a fully passing native suite on a permitted host.
After that, the bounded [M1](roadmap.md) adds small `i32` functions and explicit
C interoperability. Pointers, a memory model, struct layout, assembly contracts,
freestanding targets and QEMU boot remain later work.
