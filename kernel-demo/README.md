# ELYN kernel K2 (experimental)

Created by **Ali Raed**. The kernel policy is in [kernel.elyn](kernel.elyn).
This is a small 32-bit x86/Multiboot experiment, not a complete operating system.
The [K2 page allocator](../docs/page-allocator.md) explains the memory map,
ownership rules, panic codes and verification. The [K0 design](../docs/kernel-foundation.md)
records the original startup and target ABI.

تقرأ النواة خريطة الذاكرة التي يمرّرها محمّل الإقلاع، وتتحقق من السجلات
وتحسب عدد الصفحات الكاملة بلغة ELYN. يشير السطر `P=` إلى عدد صفحات
4 KiB ضمن النطاق المدعوم. يشير السطر `A=` إلى عنوان أول صفحة خصصتها
النواة بعد نجاح اختبار الكتابة والتحرير وإعادة التخصيص والتصفير.
الهدف تجريبي لمعمارية x86 بتقنية 32 بت.

From the repository root with the pinned LLVM 21.1.8 toolchain installed:

```text
npm run kernel:build
```

In Windows PowerShell use `npm.cmd`. The builder uses the same repository-local
LLVM as M1, or `ELYN_LLVM_BIN`. On Linux follow [toolchain setup](../docs/toolchain.md)
and set that variable to the pinned LLVM bin directory. Kernel builds additionally
need `ld.lld` and `llvm-objdump`, included in the pinned full LLVM archives.

The compiler target can also be used independently:

```text
node dist/cli/main.js build kernel-demo/kernel.elyn --emit llvm --target i686-none-elf -o build/kernel.ll
node dist/cli/main.js build kernel-demo/kernel.elyn --emit obj --target i686-none-elf -o build/kernel.o
```

The target emits explicit ELF32/i386 ABI metadata and static relocation, with
MMX/SSE/x87 and unwinding disabled. Host compilation remains the default.
`main()` and the M0/M1 C ABI names/semantics remain unchanged.

The build command produces `build/kernel-demo/O0/` and `O2/`, each containing:

- `kernel.elf` passes EAX and EBX to `elyn_kernel_boot(magic, info)`.
- `kernel-panic.elf` passes a null information address to the same entry to test the guard.
- LLVM bitcode, native objects, symbol listings and full disassembly.

`build-report.json` records exact LLVM versions and validated ELF metadata. It
explicitly records `bootTested: false`: successful linking is not boot evidence.
Images must be booted in a VM; they are not normal host executables.

For actual boot acceptance on Ubuntu 24.04 x64:

```sh
sudo apt-get update
sudo apt-get install -y --no-install-recommends qemu-system-x86
npm run kernel:smoke
```

Or boot already-built images, including an extracted CI artifact directory:

```text
node scripts/test-kernel-qemu.mjs --out-dir build/kernel-demo
```

Set `ELYN_QEMU` or pass `--qemu /path/to/qemu-system-i386` when QEMU is not on
PATH. Software TCG emulation is explicit; KVM/administrator privileges are not
required for the VM run. QEMU's exact installed version is retained in the
report; its Ubuntu package revision is not pinned like LLVM. No host bootloader,
system PATH or security policy is changed by these scripts.

The 32 MiB guest expects this debug-console output at each optimization level.

```text
ELYN
732803074
16384
P=7648
A=2097152
42
```

The 64 and 128 MiB guests expect `P=15840` and `P=32224` respectively. The
panic image must print `!13` and a newline. The test validates both output
and the `isa-debug-exit` status (normal 85, panic 27). All eight boots must
pass across O0 and O2. The independent `qemu-report.json` contains
actual output, status and executed command lines. Missing QEMU, a timeout,
bad output or an unexpected exit status fails rather than being skipped.

The hosted C model in `tests/host-model.c` uses stdio and returns from its fake
halt hook. `tests/maps.c` supplies synthetic records and checks page counts
against 64-bit C arithmetic. Hosted tests exercise no privileged I/O.
They also check exhaustion, rejected frees, reuse and all 1024 words of a
zeroed page. See the [K2 contract](../docs/page-allocator.md).

## Historical K0 baseline

The real shim under `arch/i686/` uses port instructions and a non-returning
halt loop; it is linked only into the freestanding images.

All four normal/panic O0/O2 boots passed in
[Linux QEMU/TCG acceptance](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50679538326/job/156381729847).
Both Windows/Linux cross-builds and the hosted model tests passed. Local
Windows image building passed, but local QEMU is absent and Windows Application
Control blocks local unsigned hosted executables. See
[verification](../docs/kernel-verification.md) for measured results and limits.
