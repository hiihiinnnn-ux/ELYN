# Kernel foundation K0 (experimental)

This records the original K0 behavior at `714ee9d`. For the current boot
entry, memory map, output and verification see [K2](page-allocator.md).

ELYN is created by Ali Raed. K0 is a small freestanding x86 experiment built
on the existing M1 language, not a production operating system. Its initial
target is 32-bit x86/Multiboot 1 so that the ELF can be boot-tested directly
with QEMU without an ISO, a disk image, or changes to the host bootloader.

The compiler adds `--target host|i686-none-elf` to `build`. `host` is the
unchanged default. `i686-none-elf` emits an explicit
`i686-unknown-none-elf` triple and the LLVM 21.1.8 Clang-probed data layout,
uses static object relocation, disables MMX/SSE/x87 for emitted functions,
and marks the freestanding ABI as non-unwinding. C providers for this target
must not throw/unwind. All i32 arithmetic, M1 signatures, diagnostics and the
`elyn_main` symbol are preserved. `check` remains target-independent.

`kernel-demo/kernel.elyn` contains the kernel entry, banner, page-byte
arithmetic and panic policy. It uses typed `extern fn` hooks for debug I/O
and halting. Those hooks are implemented in a small freestanding C shim;
32-bit assembly supplies the Multiboot header, flat GDT, aligned 16 KiB stack
and real machine entry. ELYN does not yet have pointer, raw-memory, string,
interrupt or inline-assembly syntax, so hardware access stays in that shim.

The boot stub validates the Multiboot magic, disables interrupts, clears the
direction flag, installs its own flat GDT/segments and calls the exported
`elyn_kernel_entry(i32)` using the target C ABI. It passes the loader's actual
magic rather than inventing a boot-success value. A second smoke image calls
`elyn_kernel_panic(13)` from the same ELYN object. The original `main()` is
still present for M1 compatibility and for the explicitly hosted test model.

The image links at 1 MiB using LLD and a linker script, without a C runtime,
OS process startup, dynamic loader or unresolved symbols. The builder checks
ELF32/i386 metadata, entry, load flags, stack size, Multiboot header placement
and checksum. RX/RW ELF flags are checked; they do not establish paging/NX
memory protection, which is not implemented.

Normal QEMU output is `ELYN`, the decimal Multiboot magic `732803074`, the
four-page stack-size calculation `16384`, and result `42`, each on its own
line. The panic image outputs `!13` plus a newline. Port 0xE9 supplies the
QEMU debug console, and the test-only `isa-debug-exit` device at 0xF4 reports
normal code 42 (process status 85) or panic code 13 (status 27). These devices
are emulator test interfaces, not portable hardware drivers.

ELYN and C are compiled at O0 and O2; the Assembly startup is the same at both
levels. A QEMU/TCG run is required
before claiming boot success. Static image checks and hosted hook-model tests
are recorded separately; neither is classified as a boot. QEMU availability
and exact version are reported. The host's security/boot settings are not
modified and no privileged physical I/O is attempted by hosted tests.

This experiment has no allocator, memory-map parser, page tables, IDT/IRQ
handling, scheduler, filesystem, userspace, x86-64 long mode or real-hardware
acceptance. `kernel_page_bytes` is wrapping i32 arithmetic, not a checked
physical-memory allocator. Defined ELYN recursion is still rejected. Pointers,
a memory model and layouts remain separate language milestones.

See [kernel-demo](../kernel-demo/README.md) for build and smoke commands and
the [actual verification record](kernel-verification.md).
