# K0 kernel verification

This is the historical K0 record. The [main run for 714ee9d](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50679933554)
subsequently passed both hosted jobs and all four K0 boots. See
[K1 verification](kernel-memory.md) for the current memory-map tests.

Experimental ELYN, created by Ali Raed. This record distinguishes target/image
checks, hosted models and actual virtual-machine boot. K0 targets 32-bit x86,
not x86-64 or a complete kernel.

Local Windows results:

| Check | Actual result |
| --- | --- |
| Strict TypeScript build | Passed |
| Frontend/CLI/M1/target tests | 99 passed |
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

The M0/M1 tests and their 38/42-case independent corpora remain unchanged.
CI continues those regression gates and adds hosted models, cross-target
images on Windows/Linux, and real QEMU boot on Linux. Existing Windows package
validation is retained. QEMU package installation happens only in the disposable
Linux runner; the original workstation settings remain unchanged.

Reproduce using [kernel-demo commands](../kernel-demo/README.md). A static
build must not be reported as boot success. Current target limits, C provider
contracts, and excluded features are listed in the
[kernel design](kernel-foundation.md).
