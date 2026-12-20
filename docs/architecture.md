# M0 compiler architecture

ELYN is an experimental language created by Ali Raed. The implementation is
TypeScript compiled to JavaScript for Node.js, while the generated program is
LLVM IR lowered to native machine code. These are separate execution paths:

```text
Development: TypeScript compiler sources -> tsc -> Node.js compiler CLI
Program:     .elyn -> tokens -> AST -> checked AST -> .ll -> llvm-as -> .bc -> llc -> .o
Executable:  .o + examples/harness.c -> clang + native linker -> executable
```

`lexer.ts` records token positions and preserves literal text. `parser.ts`
constructs the AST with recursive descent for statements and conventional
precedence levels. Literal values become exact `bigint` values. `semantic.ts`
checks the entry signature, types, declaration order, duplicate names, returns
and unreachable statements. A branded checked AST marks the emission boundary.
The public `check` and `compile` functions always run analysis before emission.

`llvm.ts` maps immutable locals directly to SSA values. It emits `define ccc i32
@elyn_main()` with one basic block. Generated registers use compiler-owned
names, so source names cannot collide with LLVM identifiers. Constants reduce
to signed i32 with `BigInt.asIntN(32, ...)`. Arithmetic uses `add`, `sub` and
`mul` without overflow assumptions. There are no runtime calls, allocation,
global constructors, JavaScript dependencies or external symbol references in
the generated object. Native tests inspect undefined symbols to enforce this.
The C harness uses the platform C runtime for printing; that runtime belongs
to the executable's harness, not the ELYN object.

The CLI reads a whole UTF-8 file, reports one source error, and exits nonzero on
any failure. LLVM text emission does not require external tools. Object
emission runs `llvm-as` (including verification) before `llc`, with PIC
relocation and the toolchain's default host target. No target-selection or
cross-compilation promise exists yet. LLVM does not receive a filename or
source identifier interpolated into the IR. External tools receive argument
arrays through `spawnSync`, never a shell command string; paths with spaces
are tested. Tools have a 60-second timeout and a bounded output buffer.

Each build stages its artifact beside the requested destination, then renames
it into place after success. Temporary files are removed on success or failure;
a compile/tool failure leaves existing output intact. There is no automatic
creation of output directories, incremental cache, package resolution, linker
CLI, optimizer setting or source-level debug information in M0.

The native suite verifies IR with `llvm-as` and `opt -passes=verify`, optimizes
bitcode at O0 and O2, lowers it to objects, links against the C harness, and
checks printed results. It executes generated binaries with an empty `PATH`
and no Node options, and checks that objects have no undefined symbols. Unit
tests cover the AST, declaration rules, precise diagnostics and unsupported
syntax. CLI tests exercise argument, filesystem, missing-tool and output
preservation failures. Pin checks enforce the development toolchain version.

The separate codegen suite checks LLVM-optimized return constants against
specified results, verifies native objects/symbols, and links both optimization
levels even on hosts that restrict execution. These checks are explicitly
distinguished from native runtime acceptance; they do not skip, replace or
reclassify execution failures in the complete suite.
