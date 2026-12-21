# Bounded roadmap

ELYN is experimental, created by Ali Raed. A usable kernel remains a design
goal. K1 builds on the K0 freestanding boot experiment.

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

M2 adds i32 comparisons, short-circuit conditions, structured `if`/`else`
and `while`, explicit `var` mutation, standalone calls, hexadecimal literals,
line comments, bitwise operations and defined shifts. It retains immutable
parameters and `let` bindings. Recursion remains disabled. The independent
[M2 cases](../conformance/m2/manifest.json) exercise these language rules.

K0 is a separate systems experiment using the existing M1 syntax. It adds the
explicit `i686-none-elf` compiler target, static ELF linking, Multiboot 1 Assembly
startup, a flat GDT, an aligned 16 KiB stack, and ELYN entry/panic functions
calling small C debug/halting hooks. Image checks and QEMU/TCG acceptance cover
normal and panic paths at O0/O2. See the [design](kernel-foundation.md),
[commands](../kernel-demo/README.md) and [actual verification](kernel-verification.md).
This does not supply pointers, raw-memory access, interrupts or a kernel runtime.

[K1](kernel-memory.md) passes the actual Multiboot information address to
ELYN. A C hook supplies bounded little-endian word reads. ELYN validates
the metadata, record lengths and 64-bit intervals, then counts whole pages
between 2 MiB and 4 GiB. Synthetic fixtures and QEMU boots exercise
the contract. The inventory alone grants no page ownership.

The next kernel step is a frame-selection API that returns a usable frame
number or exhaustion. Specify ownership and explicit exclusions for boot
data first. Test gaps, reserved regions, boundary frames and repeat requests
before any physical writes. A separate language step should define unsigned
integers, conversions and C ABI tests before adding typed memory access.

Later capabilities need separate designs and acceptance evidence:

| Area | Required work before a capability claim |
| --- | --- |
| Pointers and memory model | Width, provenance, null, alignment, lifetime, aliasing, mutability, unsafe access, volatile/atomic behavior |
| Struct layout | Offsets, size, padding, alignment, representation rules and target ABI fixtures |
| C/Assembly interoperability beyond M1 | Additional types, target ABI details, visibility/DLL packaging, inline/standalone assembly and clobber contracts |
| Freestanding targets beyond K0 | More architectures/ABIs, boot protocols, stack/unwind contracts and forbidden-runtime checks |
| Boot beyond K1 | Other firmware layouts, boot modules, interrupt tables and hardware drivers |

`stdlib/` remains reserved. `kernel-demo/` targets experimental 32-bit x86
guests under QEMU. Real hardware and a complete operating system remain future work.
