# Compiler architecture for M4 and K2

ELYN is experimental, created by Ali Raed. The TypeScript compiler runs on
Node.js; generated ELYN programs are native machine code, not JavaScript.

```text
.elyn -> positioned tokens -> module AST -> signature collection -> body checks
      -> call-graph cycle checks -> checked AST -> textual LLVM IR
      -> llvm-as -> bitcode -> llc -> native object
object + C harness/providers -> Clang/native linker -> executable
```

The lexer preserves decimal and hexadecimal text and source positions. `extern`/`export` are
contextual declaration modifiers so M0 value names remain valid. The recursive
descent parser builds a list of function definitions/extern signatures and
call-expression nodes. Calls bind as primaries. Arguments, parentheses and
unary operators participate in the existing 256-level recursion/depth bounds.
Literals remain exact bigint values until the checker resolves their widths.

The parser climbs the operator precedence table and distinguishes contextual
statement names from existing M1 identifiers. It limits control-flow nesting
separately from expression depth.

Semantic analysis first collects every signature in a Map, validates types,
duplicate/conflicting declarations, parameter names, reserved ABI prefixes and
the main signature. It then checks each definition in its own value scope,
initially populated with immutable parameters. Calls resolve against the full
signature table, enabling forward references. Each expression gets a type
in the checked module. Typed operands and expected types provide context
for literals. The checker validates exact type matches, integer conversions
and lexical permission to index a pointer. An iterative DFS rejects
cycles in the defined-function call graph, including unused helpers; foreign
functions are opaque leaves. A module is branded as checked only after all
passes succeed. Emission receives the checked module and its signature table.

Each definition starts with an entry block and fresh `%pN` parameters/`%vN`
registers. Private functions use LLVM internal linkage and `__elyn_fn_NAME`.
Exports use `elyn_NAME`, main retains `elyn_main`, and extern declarations use
their exact C names. All signatures/calls explicitly use `ccc` with target-specific
narrow integer attributes. No hidden
context, allocator, garbage collector or JavaScript runtime is introduced.
Immutable locals directly name SSA values. Mutable locals receive one
entry-block stack slot per declaration, eligible for LLVM promotion. An
initializer inside a loop stores to the same slot on each iteration.

The checker tracks fallthrough per block and rejects statements after
guaranteed returns. The emitter branches to joins only from live paths.
Each loop has a condition, body and exit. A returning body has no back edge.
Logical operators branch around the skipped operand and merge canonical
0/1 values with a phi using the actual predecessor blocks. Comparisons use signed or unsigned
`icmp` predicates with zero extension to i32. Shift counts are masked before LLVM shifts
so the generated program has defined behavior at counts such as 32 or -1.

Native pointers lower to LLVM `ptr`. Indexed accesses use an element-typed
`getelementptr` without `inbounds`. A u32 index is zero-extended for x64.
Loads and stores use `volatile` and `align 1`. Conversions use `trunc`,
`zext`, `sext` or the existing register for equal-width types.

Expression emission completes a binary left operand before its right operand
and emits call arguments left to right before the call itself. Initializers
are emitted once even if their binding is unused. Externs have no purity or
memory-effect assumptions, preserving foreign side effects during LLVM
optimization. `add`, `sub` and `mul` still omit `nsw`/`nuw`, so overflow wraps.
Function names are lexer-validated ASCII identifiers and ABI prefixes are
reserved before emission; arbitrary source text never enters LLVM symbol syntax.

M0 objects still have no undefined runtime symbols. M1 objects may reference
the C functions explicitly declared by their source. Linkers require matching
providers; the compiler cannot validate a C implementation's real prototype or
behavior. Object symbols are checked in both optimization modes, including
private-helper invisibility and the exact expected import/export sets.

The [VS Code extension](vscode.md) calls the same checker on unsaved buffers.
The bounded preview evaluator uses the checked AST and its exact expression
widths. It has no foreign-call or pointer implementation. Native `run` and
`build --emit exe` feed LLVM IR and the console entry to the Clang driver.
The driver is invoked with an argument array. Output is staged privately and
only a successful link replaces a destination executable.

The CLI retains `check` and `build --emit llvm|obj`. Its object path
verifies with `llvm-as` before lowering with `llc`. Output is staged next to its
destination and atomically renamed after success, preserving old output on
source/tool failure. Tool invocations use argument arrays, bounded output and
a 60-second timeout. The optional build target is resolved before output
staging; `host` preserves the original IR and PIC lowering. `i686-none-elf`
adds a fixed LLVM triple/data layout, non-unwinding freestanding attributes,
disabled SIMD/FPU features and static object relocation. `check` remains
target-independent. There is no general linker configuration, module/package resolver or source
debug information.

The separate kernel image builder links the ELYN object with minimal freestanding
C hardware hooks and Multiboot Assembly startup using pinned LLD. A linker
script places the ELF at 1 MiB with separate RX/RW load segments and a 16 KiB
stack. `compiler/kernel-image.ts` checks the linked ELF header, imports, entry,
stack and Multiboot checksum/placement; it is an image assertion helper, not a
general-purpose or adversarial ELF loader. The builder also rejects unexpected
SIMD/FPU/syscall instructions. The QEMU runner independently checks exact
debug output and exit status for normal and panic images at O0/O2. A hosted
C hook model tests ELYN policy separately and is never called boot evidence.
K1 adds the Multiboot address argument, a bounded word reader and a check
that all load segments fit below 2 MiB. ELYN validates the map and counts
pages. See the [boot/ABI contract](kernel-memory.md).

All M0 Node tests and the 38-case black-box corpus remain regression gates.
M0 syntax tests whose constructs are now parsed retain their original invalid
sources and assert entry-arity, duplicate-entry and recursion diagnostics.
M1 adds function/scope/ABI/recursion tests, real LLVM/link checks, and a separate
42-case black-box corpus (19 valid, 23 invalid). The new Python runner imports
no compiler internals and uses explicit expected signed results. Its 11 own
self-tests validate runner failure/report contracts and are counted separately.

For every valid M1 case, the runner checks the source, emits/verifies LLVM,
checks CLI object emission, then optimizes and lowers at both O0 and O2,
checks object symbols, links independent C sources, and executes with no Node
options and an empty PATH. Codegen-only mode is separately labelled and never
claims execution. The four public examples use the same independent harness
with their own manifest, and retain IR/bitcode/objects/executables and JSON
output evidence. CI runs native M1 cases and examples on Windows/Linux x64.

The same independent runner accepts a separate M2 manifest with 12 valid
and 10 invalid programs. It checks masks, shift counts, branch side effects,
loop storage and return paths on both hosts. The hosted kernel model also
checks synthetic input against independent 64-bit arithmetic. Linux runs
the freestanding images under QEMU at three memory sizes and injects a
missing boot record at both optimization levels.

M3 adds [24 independent cases](../conformance/m3/manifest.json) using that
runner. [K2](page-allocator.md) keeps the K1 count-only entry and adds a pair
of physical page bitmaps in reserved zero-filled storage. The ELF verifier
checks that storage separately from the stack. Hosted tests model physical
memory with C arrays. The guest writes to allocated pages with paging off.
