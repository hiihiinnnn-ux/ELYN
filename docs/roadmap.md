# Bounded roadmap

ELYN is experimental, created by Ali Raed. Kernel development remains a design
goal, not a delivered capability.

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

Later capabilities need separate designs and acceptance evidence:

| Area | Required work before a capability claim |
| --- | --- |
| Pointers and memory model | Width, provenance, null, alignment, lifetime, aliasing, mutability, unsafe access, volatile/atomic behavior |
| Struct layout | Offsets, size, padding, alignment, representation rules and target ABI fixtures |
| C/Assembly interoperability beyond M1 | Additional types, target ABI details, visibility/DLL packaging, inline/standalone assembly and clobber contracts |
| Freestanding targets | Explicit triples/layouts, linker scripts, entry points, panic behavior, no hosted CRT and forbidden-runtime checks |
| QEMU boot | One architecture/boot protocol, assembly startup, reproducible image and automated serial-output boot evidence |

`stdlib/` and `kernel-demo/` remain reserved. Hosted C interoperation does not
establish a memory model, freestanding support or operating-system bootability.
