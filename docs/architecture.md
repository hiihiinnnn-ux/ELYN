# Compiler architecture: M1 and K0

ELYN is experimental, created by Ali Raed. The TypeScript compiler runs on
Node.js; generated ELYN programs are native machine code, not JavaScript.

```text
.elyn -> positioned tokens -> module AST -> signature collection -> body checks
      -> call-graph cycle checks -> checked AST -> textual LLVM IR
      -> llvm-as -> bitcode -> llc -> native object
object + C harness/providers -> Clang/native linker -> executable
```

The lexer preserves decimal text and source positions. `extern`/`export` are
contextual declaration modifiers so M0 value names remain valid. The recursive
descent parser builds a list of function definitions/extern signatures and
call-expression nodes. Calls bind as primaries. Arguments, parentheses and
unary operators participate in the existing 256-level recursion/depth bounds.
Integer parsing remains exact bigint followed by signed i32 reduction.

Semantic analysis first collects every signature in a Map, validates types,
duplicate/conflicting declarations, parameter names, reserved ABI prefixes and
the main signature. It then checks each definition in its own value scope,
initially populated with immutable parameters. Calls resolve against the full
signature table, enabling forward references. All expressions have type i32;
non-i32 annotations/literals and invalid argument expressions are rejected.
There is no conversion or first-class function type. An iterative DFS rejects
cycles in the defined-function call graph, including unused helpers; foreign
functions are opaque leaves. A module is branded as checked only after all
passes succeed. Emission receives the checked module and its signature table.

Each definition emits a separate SSA block and fresh `%pN` parameters/`%vN`
registers. Private functions use LLVM internal linkage and `__elyn_fn_NAME`;
exports use `elyn_NAME`, main retains `elyn_main`, and extern declarations use
their exact C names. All signatures/calls explicitly use `ccc i32`. No hidden
context, allocator, garbage collector or JavaScript runtime is introduced.
Immutable locals directly name SSA values rather than stack slots.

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

The CLI still provides `check` and `build --emit llvm|obj`. Its object path
verifies with `llvm-as` before lowering with `llc`. Output is staged next to its
destination and atomically renamed after success, preserving old output on
source/tool failure. Tool invocations use argument arrays, bounded output and
a 60-second timeout. The optional build target is resolved before output
staging; `host` preserves the original IR and PIC lowering. `i686-none-elf`
adds a fixed LLVM triple/data layout, non-unwinding freestanding attributes,
disabled SIMD/FPU features and static object relocation. `check` remains
target-independent. There is no linker CLI, module/package resolver or source
debug information.

The separate K0 image builder links the ELYN object with minimal freestanding
C hardware hooks and Multiboot Assembly startup using pinned LLD. A linker
script places the ELF at 1 MiB with separate RX/RW load segments and a 16 KiB
stack. `compiler/kernel-image.ts` checks the linked ELF header, imports, entry,
stack and Multiboot checksum/placement; it is an image assertion helper, not a
general-purpose or adversarial ELF loader. The builder also rejects unexpected
SIMD/FPU/syscall instructions. The QEMU runner independently checks exact
debug output and exit status for normal and panic images at O0/O2. A hosted
C hook model tests ELYN policy separately and is never called boot evidence.
See the [boot/ABI contract](kernel-foundation.md).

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
