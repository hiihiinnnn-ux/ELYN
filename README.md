# ELYN — native language

ELYN is an experimental systems programming language created by **Ali Raed**.
M4 adds console output, standalone executable builds and an installable
[VS Code extension](docs/vscode.md). Open a `.elyn` file, use the play button
to preview unsaved edits, or run **ELYN: Build Executable** with Clang.

From the repository root after installing the pinned Node.js and npm versions

```sh
npm ci --ignore-scripts
npm run vscode:package
code --install-extension build/elyn-language.vsix
code examples/welcome.elyn
```

Use `npm.cmd` in PowerShell. The [starter](examples/welcome.elyn) prints
`Hello from ELYN!`, `The answer is` and `42` on separate lines. Preview runs
inside VS Code. Native programs run independently of the editor.

M3 adds `u8`, `u16`, `u32`, `u64`, integer conversions and typed pointers.
The [K2 kernel](kernel-demo/README.md) reads a Multiboot memory map and
allocates, clears and recycles 4 KiB physical pages in a 32-bit x86 guest.
The [allocator](kernel-demo/kernel.elyn) is written in ELYN. Assembly sets
up the processor and C supplies storage, address translation and debug I/O.

**Windows download:** [Installer and portable ZIP](https://github.com/hiihiinnnn-ux/ELYN/releases/latest)
· [Install and use the packaged compiler](docs/install-windows.md).
Release packages include a private Node.js runtime; no global Node/npm is needed
for source checking and LLVM text emission. Native toolchains remain separate.
The `v0.0.1` release is the M0 compiler. Build from source for the current language and kernel.

**Start here:** [Windows + VS Code, العربية](docs/tutorials/windows-vscode.ar.md)
· [English walkthrough](docs/tutorials/windows-vscode.en.md).
The guides cover installation, your first `.elyn` file, native execution,
GitHub and the included VS Code tasks. For M1 functions and C linkage, use the
[four-example guide](examples/m1/README.md).

The compiler/CLI are written in TypeScript and run on Node.js during development.
**ELYN compiles to textual LLVM IR and native objects, not JavaScript.** Generated
programs need neither Node.js nor a JavaScript engine. ELYN has its own grammar
with TypeScript-inspired readability, not TypeScript compatibility.

```elyn
fn main() -> i32 {
    return multiply(6, 7);
}

fn multiply(left: i32, right: i32) -> i32 {
    return left * right;
}
```

M1 supports forward/nested calls, typed immutable parameters, function-local
bindings, `export fn add(...)` (C symbol `elyn_add`) and `extern fn c_helper(...);`
(exact C symbol `c_helper`). `main()` retains `elyn_main`. Integer arithmetic
wraps at the operand width. Argument evaluation is left to right. Defined
recursive call cycles are rejected. See the exact [language rules](docs/language.md)
before extending an example.

Here is a complete M2 program that finds the first set bit in a mask.
The [executable case](conformance/m2/cases/valid/loop-return.elyn) also tests
an empty mask and the top bit.

```elyn
fn main() -> i32 {
    let mask: i32 = 0x4000;
    var bit: i32 = 0;
    while (bit < 32) {
        if (mask & (1 << bit)) { return bit; }
        bit = bit + 1;
    }
    return -1;
}
```

This returns `14`. Only `var` locals can change. Conditions treat zero as
false and `&&` and `||` short-circuit. Use `>>>` for a zero-filling shift.

M3 can update a caller-supplied word in place. The caller must supply a
live, writable buffer and a valid index. `unsafe` makes the access explicit.

```elyn
export fn set_flag(words: *u32, index: u32, mask: u32) -> u32 {
    unsafe {
        words[index] = words[index] | mask;
        return words[index];
    }
}
```

See the complete [typed memory example](conformance/m3/cases/valid/memory-abi.elyn)
and its [C harness](conformance/m3/support/abi.c). Run `npm run test:m3` for
the 24 independent cases, including the C harness at O0 and O2.

Use Node **26.13.0**, npm **12.2.1**, TypeScript **5.9.3**, LLVM **21.1.8**, and
Python 3.10+ for independent acceptance tests. LLVM and npm dependencies remain
pinned. Native C linking also needs host C development tools/headers. Full
[toolchain setup](docs/toolchain.md) documents Windows SDK/MSVC and Linux needs.

From PowerShell at the repository root:

```powershell
npm.cmd ci --ignore-scripts
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-llvm.ps1
npm.cmd run verify
npm.cmd run examples:m1
npm.cmd run test:m2
npm.cmd run test:m3
npm.cmd run kernel:build
```

On Ubuntu 24.04 x64:

```sh
npm ci --ignore-scripts
bash scripts/setup-llvm.sh
export ELYN_LLVM_BIN="$PWD/.tools/llvm-21.1.8-linux-x64/bin"
npm run verify
npm run examples:m1
npm run test:m2
npm run test:m3
npm run kernel:build
```

The four M1 examples each print `42` at O0 and O2: ELYN calling ELYN, C calling
an export, ELYN calling a C helper, and nested wrapping calls. The
[example guide](examples/m1/README.md) gives every source/C prototype and exact
per-example command. JSON results and runnable artifacts go into `build/`.
Actual measured results and host limitations are in
[M1 verification](docs/m1-verification.md); [M0 verification](docs/verification.md)
remains available as historical baseline evidence. The original development
machine's Windows Application Control can block unsigned executable launches;
its policy is left unchanged.

Hosted [M1 acceptance](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50674325254)
passed 138 Node tests and all 42 independent M1 cases on each platform. Every
public example printed `42` at both levels on both hosts. The unchanged M0
corpus also passed all 38 native cases on Linux.

The CLI contract is preserved:

```text
elyn check <file>
elyn build <file> --emit llvm -o <output.ll>
elyn build <file> --emit obj -o <output.o>
elyn build <file> --emit obj --target i686-none-elf -o <output.o>
```

`npm run elyn --` invokes the built CLI. `check`/LLVM text emission need no LLVM
installation. Object builds require `llvm-as` and `llc`; C providers/harnesses
are linked separately. Output directories must exist. Errors include source
locations where applicable, use stderr and exit nonzero. There is no linker or
package-manager subcommand.

The optional `--target` defaults to `host`. `i686-none-elf` produces a 32-bit
freestanding ELF object; it requires the separate startup, hardware hooks and
linker script in `kernel-demo/` to boot. Build all normal/panic images at O0/O2
with `npm run kernel:build` (`npm.cmd` on Windows). With QEMU installed,
`npm run kernel:smoke` also asserts exact boot output ending in `42` and the
panic path. See the [build/boot commands](kernel-demo/README.md),
[target contract](docs/kernel-foundation.md) and
[actual K0 verification](docs/kernel-verification.md).
The [K0 acceptance run](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50679538326)
passed 150 Node tests per host, both independent regression corpora, and all
four Linux QEMU normal/panic boots. The normal guest printed `42` at O0/O2.

| Directory | Responsibility |
| --- | --- |
| `compiler/`, `cli/` | TypeScript lexer/parser, module AST, semantic passes, LLVM emitter and CLI |
| `editor/vscode/` | Language support, completions, diagnostics, snippets, preview and native commands |
| `examples/` | Preserved M0 programs and C harness |
| `examples/m1/` | Four complete function/C examples and expected-output manifest |
| `tests/` | Compiler, native ABI, hosted memory-map and kernel image checks |
| `conformance/` | Unchanged 38-case M0 corpus/runner |
| `conformance/m1/` | Independent 42-case M1 corpus, C fixtures and runner |
| `conformance/m2/` | 22 independent systems language cases using the same runner |
| `conformance/m3/` | Unsigned arithmetic, conversions, typed memory and C ABI cases |
| `docs/` | Language, architecture, setup, roadmap and verification |
| `kernel-demo/` | Experimental freestanding i686 ELYN entry, C hardware hooks, Assembly startup and linker script |
| `stdlib/` | Reserved for a later milestone |

`npm test` runs all Node tests; `npm run verify` also enforces toolchain pins.
`npm run test:unit` checks compiler/CLI/function semantics without LLVM.
`npm run test:codegen` verifies/links Node test programs without execution.
`npm run test:m1` runs independent native M1 acceptance at O0/O2;
`npm run test:codegen:m1` explicitly checks/link-builds those cases without
executing them. Codegen/check modes do not establish native execution, and
native failures are never silently skipped.

With QEMU installed, `npm run kernel:smoke` checks the page count, physical
writes, page reuse and zeroing on 32, 64 and 128 MiB guests. It also exercises
a missing boot record at both optimization levels. See the
[K2 contract and verification](docs/page-allocator.md).
