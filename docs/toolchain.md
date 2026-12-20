# Pinned M0 toolchain

ELYN is experimental, created by Ali Raed. `toolchain.lock.json`, `.node-version`
and `package-lock.json` record the development toolchain:

| Component | Version |
| --- | --- |
| Node.js | 26.13.0 |
| npm | 12.2.1 |
| TypeScript | 5.9.3 |
| Node type declarations | 26.0.0 |
| LLVM (`llvm-as`, `opt`, `llc`, `clang`, `llvm-nm`, `llvm-readobj`) | 21.1.8 |
| Locally installed MSVC tools | 14.52.37025 (`cl` 19.52.37032) |
| Locally installed Windows SDK | 10.0.26100.0 |
| Locally verified native target | x86_64-pc-windows-msvc |

Initial discovery found Node/npm/pnpm, MSVC and the SDK; LLVM, GCC, Yarn and
WSL were unavailable. M0 uses npm, not pnpm. LLVM was provisioned locally as a
portable dependency without a global installation, PATH change or system change.

The setup script downloads the **full Windows x64 tool archive**, not just the
LLVM installer, because the compiler needs `llvm-as` and `llc`, and verification
also uses `opt` and the object inspection tools. Source:
[official LLVM 21.1.8 release](https://github.com/llvm/llvm-project/releases/tag/llvmorg-21.1.8).
The archive is about 943 MB; extraction selects `bin/` and `lib/clang/`. Allow
several GB of free disk space. Its SHA-256 is pinned to:

```text
749d22f565fcd5718dbed06512572d0e5353b502c03fe1f7f17ee8b8aca21a47
```

From the repository root on Windows x64:

```powershell
node --version
npm.cmd --version
npm.cmd ci --ignore-scripts
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-llvm.ps1
npm.cmd run verify
```

Native linking requires Visual Studio C++ build tools and a Windows SDK. Clang
discovers the installed native toolchain; use a Visual Studio developer shell
if automatic discovery is unavailable. `cl.exe` was identified but is not the
ELYN backend: `llc` produces objects and Clang drives the C harness and linker.
The development dependencies and LLVM release are pinned. Hosted CI supplies
its own installed MSVC/SDK versions through `windows-2025`, which can differ
from the local versions recorded above. This is a reproducible compiler/test
procedure, not a claim of bit-for-bit reproducible executables across SDKs/OSes.

Tool lookup is: explicit `ELYN_LLVM_BIN` directory, otherwise repository-local
LLVM, then `PATH`. An explicit directory is authoritative so a broken setting
produces a clear error. For an existing installation:

```powershell
$env:ELYN_LLVM_BIN = 'C:\path\to\LLVM\bin'
npm.cmd run verify
```

`npm run verify` checks exact Node/npm/TypeScript/LLVM versions before running
tests. The CLI itself permits other tool versions to run, but those are outside
the pinned M0 verification contract. `npm test` runs all tests without the
version gate. Without native tools, use `npm run test:unit` for explicitly
limited frontend/CLI validation; it is not a complete M0 verification.
`npm run test:codegen` requires LLVM and the native linker but does not execute
generated binaries. It verifies/link-checks every representative case at O0/O2.
Application Control can block unsigned native binaries even when compilation
and linking succeed; [verification.md](verification.md) records the local
policy failures. The complete suite keeps these failures visible and nonzero.

To inspect and verify the example independently:

```powershell
$llvm = '.\.tools\clang+llvm-21.1.8-x86_64-pc-windows-msvc\bin'
& "$llvm\llvm-as.exe" build/answer.ll -o build/answer.bc
& "$llvm\opt.exe" -passes=verify -disable-output build/answer.bc
& "$llvm\llvm-readobj.exe" --file-headers build/answer.o
& "$llvm\llvm-nm.exe" --defined-only --extern-only build/answer.o
& "$llvm\llvm-nm.exe" --undefined-only build/answer.o
```

Expected: verification succeeds, the native object header identifies x86-64
COFF on Windows, defined symbols include `T elyn_main`, and undefined-symbol
output is empty. The linked C harness uses the host C runtime for `printf`.
The ELYN object does not depend on that runtime or on Node.js.

GitHub Actions pins checkout/setup-node by commit, installs the locked npm
dependencies and checksum-pinned LLVM archive, runs `npm run verify`, and
repeats the public example's compile/link/run sequence. The workflow requires
network access for the pinned downloads; its hosted result must be checked
separately after a push.
