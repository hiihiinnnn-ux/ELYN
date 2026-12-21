# ELYN kernel foundation K0 (experimental)

Created by **Ali Raed**. The kernel policy is in [kernel.elyn](kernel.elyn).
This is a small 32-bit x86/Multiboot experiment, not a complete operating system.
The [design and target contract](../docs/kernel-foundation.md) specify exactly
which work is ELYN and which low-level work is supplied by C/Assembly.

بداية تجريبية للكيرنل: منطق الدخول و`panic` مكتوب بلغة ELYN، وطبقة صغيرة
بلغة C وAssembly تضبط المعالج والمكدس والإخراج. الهدف الحالي x86 ‏32-bit،
ولا توجد إدارة ذاكرة أو مقاطعات أو scheduler أو دعم x86-64 بعد.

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

- `kernel.elf`: normal Multiboot entry into exported `elyn_kernel_entry`.
- `kernel-panic.elf`: the same ELYN object with a boot stub invoking `elyn_kernel_panic(13)`.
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

Expected normal debug-console output at each optimization level:

```text
ELYN
732803074
16384
42
```

The panic image must print `!13` and a newline. The test validates both output
and the `isa-debug-exit` status: normal 85, panic 27. Four successful runs are
required: normal/panic at O0/O2. The independent `qemu-report.json` contains
actual output, status and executed command lines. Missing QEMU, a timeout,
bad output or an unexpected exit status fails rather than being skipped.

The hosted C model in `tests/host-model.c` uses stdio and returns from its fake
halt hook. Its tests verify ELYN call policy only, never privileged I/O or boot.
The real shim under `arch/i686/` uses port instructions and a non-returning
halt loop; it is linked only into the freestanding images.

All four normal/panic O0/O2 boots passed in
[Linux QEMU/TCG acceptance](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50679538326/job/156381729847).
Both Windows/Linux cross-builds and the hosted model tests passed. Local
Windows image building passed, but local QEMU is absent and Windows Application
Control blocks local unsigned hosted executables. See
[verification](../docs/kernel-verification.md) for measured results and limits.
