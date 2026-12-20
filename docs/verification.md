# ELYN compiler verification

The M1 functions/C interoperability results are recorded in
[M1 verification](m1-verification.md). The following section preserves the
historical M0 acceptance evidence.

## M0 implementation and verification

ELYN is experimental, created by Ali Raed. **M0 native acceptance passed on
Windows x64 and Linux x64 in GitHub Actions on 2026-12-20.**

The verified implementation commit is
[`d239a4641553b94ca603599437660b24e062058a`](https://github.com/hiihiinnnn-ux/ELYN/commit/d239a4641553b94ca603599437660b24e062058a).
The complete [Actions run](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50647075691)
finished successfully. Its exact pinned tool versions are recorded in
`toolchain.lock.json`: Node 26.13.0, npm 12.2.1, TypeScript 5.9.3, and LLVM 21.1.8.

| Hosted check | Windows 2025 x64 | Ubuntu 24.04 x64 |
| --- | --- | --- |
| Locked dependencies and strict TypeScript build | Passed | Passed |
| Exact toolchain version checks | Passed | Passed |
| Complete compiler/CLI/codegen/native suite | **91 passed, 0 failed, 0 skipped** | **91 passed, 0 failed, 0 skipped** |
| Native C harness example | **Printed `42`** | **Printed `42`** |
| Independent M0 conformance | Run on Linux | **38/38 passed in native mode** |
| Independent runner self-tests | Run on Linux | **15 passed** |

Direct job logs:

- [Windows native verification](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50647075691/job/156280002419).
- [Linux native verification and independent conformance](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50647075691/job/156280002710).

Each full suite includes 47 compiler/CLI tests, 20 LLVM/codegen/link tests and
24 native/integration tests. Representative programs are LLVM-verified,
optimized and executed through the C ABI harness at both O0 and O2. Coverage
includes precedence, grouping, unary minus, local resolution, invalid types,
duplicate names, malformed input, missing returns, wrapping add/subtract/
multiply/negation, and integers beyond JavaScript number precision.

All 22 valid independent conformance programs were checked, emitted as LLVM,
LLVM-verified, built as native objects, linked and executed against fixed
expected signed results. All 16 invalid programs were rejected with filename,
line and column diagnostics. Runner self-tests are counted separately from
language acceptance. No corpus cases were weakened to obtain the result.

The public example was checked, emitted as LLVM and object code, independently
verified with `llvm-as` and `opt`, linked with `examples/harness.c`, and executed.
The example verifier requires exact `42` plus a newline and records that output
in `build/native-example.json`. Both hosted platforms satisfied the assertion.

The example IR is:

```llvm
; ELYN M0 - experimental native compiler by Ali Raed
define ccc i32 @elyn_main() {
entry:
  %v0 = mul i32 6, 7
  ret i32 %v0
}
```

Object inspections verify native headers, external symbol `elyn_main`, and no
undefined runtime symbols. Native tests execute with an empty `PATH` and no
Node options. Generated programs require no Node.js or JavaScript engine. The
C harness provides its platform C runtime for printing.

Actions retains platform-specific artifacts for 14 days, including
`verification.log`, `native-example.json`, `answer.ll`, `answer.bc`, `answer.o`
and the native executable. Linux also retains `conformance-native.json`.
Artifact names include the platform and exact commit SHA. Reproduce with the
[pinned setup commands](toolchain.md), `npm run verify`, and
`node scripts/verify-example.mjs`.

The portability fix made before hosted verification replaces hard links in
the intentional LLVM-failure fixture: Windows uses file copies so workspace
and temp directories may be on different drives; Linux uses symlinks to retain
the executable's shared-library origin. The expected tool failure remains
mandatory, with output preservation and cleanup assertions unchanged.

The original local Windows machine's Application Control policy blocked some
unsigned executable launches. Its earlier 91-test run had 72 passes and 19
startup failures, corroborated by Code Integrity events 3033/3077. That policy
was not changed. Local logs remain under ignored `build/`; they do not replace
the now-successful hosted acceptance evidence.

Verified targets are hosted Windows x64 and Linux x64. macOS, other
architectures, freestanding targets and QEMU boot remain untested. M0 does not
implement pointers, struct layout, a memory model, a standard library or a
kernel. The subsequent [M1 functions/C milestone](roadmap.md) has its own
verification record linked above.
