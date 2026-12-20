# ELYN — native language

ELYN is a systems programming language created by **Ali Raed**.
M0 is a small native compiler foundation. Kernel development is a future design
goal; this release does not implement a kernel or a freestanding environment.

**Windows download:** [Installer and portable ZIP](https://github.com/hiihiinnnn-ux/ELYN/releases/latest)
· [Install and use the packaged compiler](docs/install-windows.md).
Release packages include a private Node.js runtime; no global Node/npm is needed
for source checking and LLVM text emission. Native toolchains remain separate.

**Start here:** [Windows + VS Code, العربية](docs/tutorials/windows-vscode.ar.md)
· [English walkthrough](docs/tutorials/windows-vscode.en.md).
The guides cover installation, your first `.elyn` file, native execution,
GitHub and the included VS Code tasks.

The compiler and CLI are written in TypeScript and run on Node.js during
development. **ELYN programs compile to textual LLVM IR and native object files,
not JavaScript.** Generated programs require neither Node.js nor a JavaScript
engine. ELYN has its own grammar and semantics, with TypeScript-inspired
readability; it does not implement TypeScript compatibility.

```elyn
fn main() -> i32 {
    let value: i32 = 6 * 7;
    return value;
}
```

Use Node **26.13.0**, npm **12.2.1**, and LLVM **21.1.8**. The lockfiles pin npm
dependencies and the verified LLVM archive. Windows native linking also needs
the MSVC C build tools and Windows SDK described in [toolchain setup](docs/toolchain.md).

From PowerShell in the repository root:

```powershell
npm.cmd ci
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-llvm.ps1
npm.cmd run verify
New-Item -ItemType Directory -Force build | Out-Null
npm.cmd run elyn -- check examples/answer.elyn
npm.cmd run elyn -- build examples/answer.elyn --emit llvm -o build/answer.ll
npm.cmd run elyn -- build examples/answer.elyn --emit obj -o build/answer.o
& '.\.tools\clang+llvm-21.1.8-x86_64-pc-windows-msvc\bin\clang.exe' examples/harness.c build/answer.o -o build/answer.exe
.\build\answer.exe
```

The final command prints `42` followed by a newline. `npm run elyn --` invokes
the compiled `elyn` CLI; its package bin entry also allows `elyn` when installed
or linked into a development environment. `check` and `--emit llvm` work without
LLVM installed. Object generation requires `llvm-as` and `llc`. Output
directories must already exist. Failures print an error to stderr and exit 1.

For Ubuntu 24.04 x64 with the platform C development tools installed:

```sh
npm ci --ignore-scripts
bash scripts/setup-llvm.sh
export ELYN_LLVM_BIN="$PWD/.tools/llvm-21.1.8-linux-x64/bin"
npm run verify
node scripts/verify-example.mjs
```

The example verifier prints `42` and records its observed output under `build/`.
GitHub Actions passed all **91 tests on both Windows x64 and Linux x64**,
including native execution at O0/O2. Both standalone examples printed `42`.
Linux also passed all **38 independent conformance cases** and **15 runner
self-tests**. See [verification results and run links](docs/verification.md).
Windows Application Control still restricts unsigned executable launches on
the original development machine; its policy was left unchanged.

Repository layout:

| Directory | Responsibility |
| --- | --- |
| `compiler/` | Lexer, parser, AST, semantic analysis, LLVM emission and tool execution |
| `cli/` | `check` and `build` entry point |
| `examples/` | Executable ELYN sources and C ABI harness |
| `tests/` | Compiler, CLI, LLVM verification and native integration tests |
| `conformance/` | Independent black-box M0 corpus and runner |
| `docs/` | [Language](docs/language.md), [architecture](docs/architecture.md), [toolchain](docs/toolchain.md), [roadmap](docs/roadmap.md) |
| `stdlib/`, `kernel-demo/` | Reserved for later milestones |

`npm test` builds and runs **all** tests. Missing native tools fail the suite;
there are no skipped native checks. `npm run test:unit` runs the compiler and CLI
tests without LLVM. See [verification evidence](docs/verification.md) for the
actual local results and limits.

`npm run test:codegen` verifies LLVM semantics, native object generation and C
linking at O0/O2 without executing the resulting binaries. This is useful when
host execution policy blocks programs; it does not replace the native suite.
