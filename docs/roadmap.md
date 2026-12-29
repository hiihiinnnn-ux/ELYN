# Bounded roadmap

ELYN is experimental, created by Ali Raed. A usable kernel remains a design
goal. K2 adds page ownership to the K1 memory inventory.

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

M4 adds hosted `println`, preview, native execution, standalone executables
and [VS Code support](vscode.md). The editor works on single documents.
General string values, a module system, a debugger and multi-file analysis
remain separate work.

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

M3 adds unsigned integer widths, explicit casts and lexical `unsafe` blocks
for typed pointer reads and writes. The [M3 cases](../conformance/m3/manifest.json)
test both C ABI directions, conversions, evaluation order and diagnostics.

[K2](page-allocator.md) manages whole physical pages with a pair of bitmaps.
It supports raw and zeroed allocation, free counts, reuse and rejection of
invalid frees. A boot probe checks real guest memory and restores the count.

The next bounded kernel experiment is an i686 identity map using zeroed K2
frames for a page directory and page tables. Specify mappings for the kernel,
stack, metadata and required low-memory data, validate entries in a hosted
model and verify that a QEMU guest can enable paging and still read and write
an allocated frame. Keep process isolation and a general heap separate.

Later capabilities need separate designs and acceptance evidence:

| Area | Required work before a capability claim |
| --- | --- |
| Memory safety and concurrency | Bounds, lifetime, provenance, read-only pointers, aliasing, atomics and synchronization |
| Struct layout | Offsets, size, padding, alignment, representation rules and target ABI fixtures |
| C/Assembly interoperability beyond M1 | Additional types, target ABI details, visibility/DLL packaging, inline/standalone assembly and clobber contracts |
| Freestanding targets beyond K0 | More architectures/ABIs, boot protocols, stack/unwind contracts and forbidden-runtime checks |
| Boot beyond K2 | Other firmware layouts, boot modules, interrupt tables and hardware drivers |

`stdlib/` remains reserved. `kernel-demo/` targets experimental 32-bit x86
guests under QEMU. Real hardware and a complete operating system remain future work.
