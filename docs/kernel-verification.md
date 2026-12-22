# K0 kernel verification

This is the historical K0 record. The [main run for 714ee9d](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50679933554)
subsequently passed both hosted jobs and all four K0 boots. See
[K2 verification](page-allocator.md) for the current memory and allocator tests.

Experimental ELYN, created by Ali Raed. This record distinguishes target/image
checks, hosted models and actual virtual-machine boot. K0 targets 32-bit x86,
not x86-64 or a complete kernel.

Implementation commit
[`67a3e47`](https://github.com/hiihiinnnn-ux/ELYN/commit/67a3e476ed24e17684943648c3083c84eca182cf)
passed [native acceptance run 50679538326](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50679538326)
on 2026-12-20. Both jobs passed:
[Linux](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50679538326/job/156381729847)
and [Windows](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50679538326/job/156381730157).
The separate [Windows package run](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50679538333)
also passed; release publication is intentionally skipped for a PR.

After PR #7 merged, the unchanged implementation on main commit
[`714ee9d`](https://github.com/hiihiinnnn-ux/ELYN/commit/714ee9db3ab75ac9238fcc5353e4c4f41fd51cd3)
passed the separate [main acceptance run 50679933554](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50679933554)
on both hosts, including all four Linux QEMU boots. This documentation update
changes no compiler, kernel, test or workflow code.

| Hosted CI acceptance | Actual result |
| --- | --- |
| Node compiler/native tests, Windows x64 | 150 passed, 0 failed |
| Node compiler/native tests, Linux x64 | 150 passed, 0 failed |
| Kernel hosted hook model, included in the 150 | O0/O2 passed on both hosts; not a boot |
| Independent M1 corpus | 42/42 passed natively at O0/O2 on both hosts |
| Four public M1 examples | All printed `42` at O0/O2 on both hosts |
| Unchanged independent M0 corpus | 38/38 passed natively on Linux |
| Runner self-tests | M1: 11 on each host; M0: 15 on Linux |
| Freestanding kernel ELF normal/panic images | All four cross-built/verified on both hosts |
| QEMU/TCG guest execution, Linux runner | All four normal/panic O0/O2 boots passed |
| Windows portable package and installer tests | Passed; no release published |

QEMU reported `8.2.2 (Debian 1:8.2.2+ds-0ubuntu1.20)` on Ubuntu 24.04 x64.
The guest is i686/32-bit x86; this is not an x86-64 kernel or a Windows QEMU
runtime claim. Both normal boots produced exactly:

```text
ELYN
732803074
16384
42
```

Both panic boots produced `!13` followed by a newline. All statuses matched:
normal 85 and panic 27, via QEMU's `isa-debug-exit`. The normal boot passed the
real loader-provided magic into ELYN. `build/kernel-demo/qemu-report.json`
retains every executed command, actual/expected output, exit status, QEMU
version and accelerator. CI artifacts retain this report, ELF images,
bitcode/objects, symbols and disassembly for 14 days.

Local Windows results:

| Check | Actual result |
| --- | --- |
| Strict TypeScript build | Passed |
| Frontend/CLI/M1/target tests | 99 passed |
| Existing LLVM/native object/C link checks (no execution) | 22 passed |
| Cross-target image tests and malformed-image rejection | 3 passed |
| Normal and panic ELF images at O0/O2 | Built, linked and statically verified |
| Target data layout | Matches actual pinned Clang 21.1.8 probe |
| Undefined image symbols | None |
| Multiboot offset/checksum and ELF entry | Passed |
| 16 KiB aligned stack; RX/RW ELF segments | Passed |
| Local QEMU boot | Not run: QEMU is not installed |
| Local hosted kernel hook-model execution | Both blocked by Windows Application Control |
| Independent M1 corpus, local codegen-only mode | 42/42 passed; not native execution |

The guest ELF has no host loader/CRT, Node runtime or unresolved library
dependencies. Its C/Assembly hooks are explicit kernel implementation code.
The actual VM acceptance requires exact debug output, the real Multiboot
loader magic, and matching exit statuses for all four images. The test report
retains QEMU version and invocation. ELF load flags are not a claim of runtime
page protection; no paging/IDT/IRQ/memory allocator is implemented.

The local hosted model compiled and linked at both levels, but Windows refused
to launch either unsigned `model.exe`. Code Integrity events 3033 and 3077
confirmed the signing-policy failure. The tests returned nonzero; they were
not skipped or counted as passes. No host security policy was changed.

The M0/M1 tests and their 38/42-case independent corpora remain unchanged.
CI continues those regression gates and adds hosted models, cross-target
images on Windows/Linux, and real QEMU boot on Linux. Existing Windows package
validation is retained. QEMU package installation happens only in the disposable
Linux runner; the original workstation settings remain unchanged.

Reproduce using [kernel-demo commands](../kernel-demo/README.md). A static
build must not be reported as boot success. Current target limits, C provider
contracts, and excluded features are listed in the
[kernel design](kernel-foundation.md).
