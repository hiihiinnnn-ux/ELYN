# ELYN on Windows with VS Code

For the current compiler and extension, follow the [M4 VS Code guide](../vscode.md).
It covers live diagnostics, preview and native executables. The steps below
describe the original M0 workflow.

Created by **Ali Raed — EL Ecosystem**. This guide covers the implemented M0
compiler. Run commands in PowerShell at the root of a cloned ELYN repository.

## Prerequisites

Use Windows x64, Git, VS Code, Node **26.13.0**, and npm **12.2.1**, matching
`.node-version` and `toolchain.lock.json`. Native object generation needs LLVM
**21.1.8**. Linking Windows executables also requires MSVC C++ build tools and
a Windows SDK. In Visual Studio Installer, select **Desktop development with
C++**, MSVC x64/x86 and a Windows SDK; the full Visual Studio IDE is optional.

Official downloads: [pinned Node release](https://nodejs.org/download/release/v26.13.0/),
[Git](https://git-scm.com/downloads/win), [VS Code](https://code.visualstudio.com/download),
[Microsoft C++ installation](https://learn.microsoft.com/en-us/cpp/build/vscpp-step-0-installation).

Open a new terminal after installation and check:

```powershell
node --version
npm.cmd --version
```

If necessary, after selecting the required Node version:

```powershell
npm.cmd install --global npm@12.2.1 --ignore-scripts
```

## Clone, open and build

```powershell
git clone https://github.com/hiihiinnnn-ux/ELYN.git
cd ELYN
code .
npm.cmd ci --ignore-scripts
npm.cmd run build
```

If `code` is unavailable, use VS Code's **File → Open Folder**. Open its terminal
through **Terminal → New Terminal**. The build creates `dist/cli/main.js`.
TypeScript runs the compiler; ELYN source compiles to LLVM/native code.

## Create and check your first file

Create and save `examples/hello.elyn` as UTF-8:

```elyn
fn main() -> i32 {
    let a: i32 = 6;
    let b: i32 = 7;
    return a * b;
}
```

M0 supports one `main`, immutable `i32` locals and `+`, `-`, `*`. Statements need
semicolons. It does not yet provide `print`, strings, comments or extra functions.
The C harness prints the function's return value. VS Code can use **Plain Text**;
the M4 extension adds ELYN language mode and editor support.

```powershell
node dist/cli/main.js check examples/hello.elyn
New-Item -ItemType Directory -Force build | Out-Null
node dist/cli/main.js build examples/hello.elyn --emit llvm -o build/hello.ll
```

Expected check output: `examples/hello.elyn: OK`. These operations do not need
LLVM installed. The `.ll` file is textual LLVM IR, not an executable. Output
directories must already exist. Rebuild after editing compiler TypeScript files.

## Set up native tools and run the bundled example

After installing the C++ build tools and SDK:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-llvm.ps1
npm.cmd run verify
node scripts/verify-example.mjs
.\build\answer.exe
```

The initial LLVM download is about **943 MB**; extraction needs several GB free.
The repository script checks the pinned SHA-256 and installs beneath `.tools/`
without changing global PATH. This ExecutionPolicy argument applies only to the
new PowerShell process. `verify` enforces pinned versions and runs the full suite.

The example script builds **`examples/answer.elyn`**, not the editor's current
file, and asserts exact `42` plus a newline. Its executable requires no Node.js;
the C harness uses the platform C runtime for printing.

## Build and run your own file

```powershell
New-Item -ItemType Directory -Force build | Out-Null
node dist/cli/main.js build examples/hello.elyn --emit obj -o build/hello.o
$llvm = '.\.tools\clang+llvm-21.1.8-x86_64-pc-windows-msvc\bin'
& "$llvm\clang.exe" examples/harness.c build/hello.o -o build/hello.exe
.\build\hello.exe
```

The example returns `42`. Change `7` to `9`, save, rebuild the object, relink and
run; expected output is `54`. Editing source alone does not update the executable.

## VS Code tasks

After installing dependencies, open a saved `.elyn` file inside the repository.
Use **Terminal → Run Task**:

| Task | Behavior |
| --- | --- |
| `ELYN: Check current file` | Builds the compiler and checks the active file; default `Ctrl+Shift+B` task |
| `ELYN: Emit LLVM current file` | Creates `build/<file basename>.ll`; no LLVM installation required |
| `ELYN: Emit native object current file` | Creates `build/<file basename>.o`; requires LLVM |
| `ELYN: Run bundled native example` | Builds and runs the bundled `answer.elyn`; requires native tools |

Source diagnostics appear in **Problems** with filename, line and column.
Current-file paths are passed as process arguments, including paths with spaces.
Output names use the source basename: equal basenames in different directories
share an output path. These are compiler tasks, not language/debugger extensions.

## GitHub workflow

For a repository you can push to, after creating the new `hello.elyn` file:

```powershell
git switch -c feat/my-first-elyn
git add examples/hello.elyn
git commit -m "Add my first ELYN program"
git push -u origin feat/my-first-elyn
```

Authenticate normally and open a PR. Otherwise fork first and clone your fork.
Commit source/documentation; `build/`, `.tools/` and `node_modules/` are ignored.
GitHub stores `.elyn` files as source; the compiler executes the build, and
GitHub Actions runs the repository's checks.

## Troubleshooting

| Symptom | Resolution |
| --- | --- |
| Missing `dist/cli/main.js` | Run `npm.cmd run build` from the repository root |
| PowerShell blocks `npm.ps1` | Use `npm.cmd` |
| Required LLVM tool missing | Finish setup or set `ELYN_LLVM_BIN` to a complete LLVM `bin` directory |
| Pinned-version check fails | Match the lockfiles; preserve the failed check |
| SDK/native linker errors | Install the C++ workload and SDK; try x64 Developer PowerShell |
| Missing output directory | Create it before calling `build` |
| Windows blocks the executable | Follow device policy or use CI evidence; do not disable device protection |

See [language](../language.md), [toolchain](../toolchain.md),
[verification](../verification.md), [Arabic guide](windows-vscode.ar.md),
and the [official Tasks documentation](https://code.visualstudio.com/docs/debugtest/tasks).
