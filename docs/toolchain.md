# Pinned native compiler toolchain

ELYN is experimental, created by Ali Raed. `toolchain.lock.json`, `.node-version`
and `package-lock.json` record the development toolchain:

| Component | Version |
| --- | --- |
| Node.js | 26.13.0 |
| npm | 12.2.1 |
| TypeScript | 5.9.3 |
| Node type declarations | 26.0.0 |
| LLVM (`llvm-as`, `opt`, `llc`, `clang`, `llvm-nm`, `llvm-readobj`, `ld.lld`, `llvm-objdump`) | 21.1.8 |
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

For Ubuntu 24.04 x64, install the platform C development headers/linker and use
the separately checksum-pinned official Linux archive:

```sh
npm ci --ignore-scripts
bash scripts/setup-llvm.sh
export ELYN_LLVM_BIN="$PWD/.tools/llvm-21.1.8-linux-x64/bin"
npm run verify
node scripts/verify-example.mjs
python3 -m unittest discover -s conformance/tests -v
python3 conformance/run.py --compiler node dist/cli/main.js \
  --llvm-as "$ELYN_LLVM_BIN/llvm-as" --cc "$ELYN_LLVM_BIN/clang" \
  --report build/conformance-native.json
```

The Linux download is about 2.02 GB; extraction retains tools, Clang resources
and shared libraries. Its pinned SHA-256 is
`b3b7f2801d15d50736acea3c73982994d025b01c2f035b91ae3b49d1b575732b`.
The 38 independent conformance cases exercise the actual compiler as a separate
process. The runner's 15 self-tests are additional runner checks and are not
counted as language acceptance cases.

M1 retains the same verified compiler toolchain pins as M0; no new native
runtime or compiler dependency is introduced. Python 3.10+ (stdlib only) drives
the existing M0 corpus and independent M1 acceptance. The M1 ABI/recursion
rules and every acceptance command are documented in the
[language specification](language.md) and [example guide](../examples/m1/README.md).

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

GitHub Actions pins checkout/setup-node/upload-artifact by commit and runs on
`windows-2025` and `ubuntu-24.04`. Each job installs the locked npm dependencies
and its checksum-pinned LLVM archive, runs all compiler/native tests, and
uses `node scripts/verify-example.mjs` to compile, link, execute and assert exact
`42` output. Both hosts run the 42-case independent M1 corpus, its 11 runner
self-tests, and all four M1 examples at O0/O2. Linux additionally runs the
unchanged 38-case M0 corpus and its 15 runner self-tests. Logs, examples, native
artifacts and JSON evidence are retained as workflow
artifacts for 14 days. The workflow requires network access for pinned downloads;
actual run results are recorded in [M1 verification](m1-verification.md), with
the historical M0 baseline in [verification.md](verification.md).

The full native workflow runs for pull requests, pushes to `main`, and manual
dispatches. Feature-branch pushes are tested through their pull request.
Concurrency groups include the event type so a PR run cannot cancel a push or
manual run. Merges therefore receive a separate native verification on `main`.

K0 uses the same pinned LLVM archive, including LLD and the disassembler; no
additional cross GCC, host C headers, CRT or 32-bit host libraries are needed
for its freestanding image. Native tests probe the Clang layout;
`npm run kernel:build` verifies/links both O0/O2 images and records exact tool
versions. The separate
QEMU/TCG acceptance requires `qemu-system-i386` (Ubuntu package
`qemu-system-x86`), or an executable selected by `ELYN_QEMU`. QEMU is not
included in the Windows compiler installer. Its distribution package is not
pinned; the actual version and commands are recorded in `qemu-report.json`.
CI installs QEMU only in its disposable Linux runner. The local Windows machine
has no QEMU, so local cross-build success alone does not prove boot. See
[K0 commands](../kernel-demo/README.md) and [verification](kernel-verification.md).
