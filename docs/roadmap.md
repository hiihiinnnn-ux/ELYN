# Bounded roadmap

ELYN is experimental, created by Ali Raed. Kernel development is a direction,
not an M0 capability.

M0 provides the `i32` expression language, checked locals, returns, LLVM text,
native objects, a C ABI export, CLI diagnostics, and an executable C harness.
Its hosted native acceptance passed on Windows x64 and Linux x64; see
[verification evidence](verification.md). M1 has not been implemented.

**Next milestone M1: small functions and C interoperability.** Add named
functions with explicitly typed `i32` parameters, calls, and `extern` C
declarations. Keep the expression types limited to `i32`. Specify name/linkage
rules, reject conflicting signatures and wrong argument counts/types, and
verify calls in both directions with a C harness. Acceptance: an ELYN helper
called by ELYN, an ELYN export called by C, and an ELYN call to a C helper, each
verified through LLVM and native execution. This milestone does not add
pointers, allocation or a kernel.

Subsequent work needs explicit decisions and tests:

| Area | Required work before a capability claim |
| --- | --- |
| Pointers and memory model | Address width, provenance, null, alignment, lifetime, aliasing, mutability, unsafe operations and volatile/atomic semantics |
| Struct layout | Field offsets, size, padding, alignment, representation attributes and ABI compatibility fixtures |
| C/Assembly interoperability | Target calling conventions, symbol visibility, external declarations, stable layouts, assembly boundaries and register/clobber contracts |
| Freestanding targets | Explicit triples/data layouts, linker scripts, entry points, panic strategy, no hosted CRT assumptions, forbidden runtime-symbol checks |
| QEMU boot | A single documented architecture/boot protocol, assembly startup, reproducible image creation, automated serial-output boot checks and bounded hardware scope |

A standard library and `kernel-demo/` stay reserved until their dependencies
are specified. M0 includes no package manager, editor extension, garbage
collector, full TypeScript compatibility or bootable operating system.
