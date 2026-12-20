# Bounded roadmap

ELYN is experimental, created by Ali Raed. A usable kernel remains a design
goal. K0 below is a small freestanding boot experiment.

M0 established the checked i32 expression language, immutable locals, wrapping
arithmetic, LLVM text/native objects, the `elyn_main` C ABI, and diagnostics.
Its original 38-case independent corpus remains unchanged.

M1 adds named i32 functions and parameters, nested calls, module-wide signature
analysis and forward references, explicit `export fn`, and `extern fn` C
providers. Each function has an independent immutable value scope. Defined
call-graph recursion is rejected until a future milestone specifies control
flow and termination boundaries. See the [language specification](language.md),
[four reproducible examples](../examples/m1/README.md), and
[actual M1 verification](m1-verification.md). This milestone includes no
pointers, allocation, structs, kernel, package manager or editor extension.

The next bounded milestone, M2, can add comparisons and structured `if`/`else`:
first specify condition types and branch semantics, then implement CFG/SSA
lowering and return-path checks with independent native acceptance. Recursion
policy should be reconsidered only with explicit control-flow/base-case rules.
M2 is not implemented by this change.

K0 is a separate systems experiment using the existing M1 syntax. It adds the
explicit `i686-none-elf` compiler target, static ELF linking, Multiboot 1 Assembly
startup, a flat GDT, an aligned 16 KiB stack, and ELYN entry/panic functions
calling small C debug/halting hooks. Image checks and QEMU/TCG acceptance cover
normal and panic paths at O0/O2. See the [design](kernel-foundation.md),
[commands](../kernel-demo/README.md) and [actual verification](kernel-verification.md).
This does not supply pointers, raw-memory access, interrupts or a kernel runtime.

The next bounded kernel step, K1, should specify and test a boot-information
contract: validate the Multiboot memory-map flags, entry sizes and bounds in a
small C/Assembly adapter and pass scalar counts to ELYN. Test malformed maps
and QEMU guests with different RAM sizes before adding allocation. This is
separate from M2's language control flow and is not implemented here.

Later capabilities need separate designs and acceptance evidence:

| Area | Required work before a capability claim |
| --- | --- |
| Pointers and memory model | Width, provenance, null, alignment, lifetime, aliasing, mutability, unsafe access, volatile/atomic behavior |
| Struct layout | Offsets, size, padding, alignment, representation rules and target ABI fixtures |
| C/Assembly interoperability beyond M1 | Additional types, target ABI details, visibility/DLL packaging, inline/standalone assembly and clobber contracts |
| Freestanding targets beyond K0 | More architectures/ABIs, boot protocols, stack/unwind contracts and forbidden-runtime checks |
| Boot beyond K0 | Firmware/bootloader support, boot-information validation, interrupt tables and hardware drivers |

`stdlib/` remains reserved. `kernel-demo/` now holds only the bounded K0
experiment. Hosted C interoperation and a successful emulator boot do not
establish a memory model or a usable operating system.
