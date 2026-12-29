# ELYN in VS Code

ELYN is experimental, created by Ali Raed. The **ELYN Language** extension
includes the compiler front end, preview evaluator and LLVM emitter. It works
in desktop VS Code 1.100 or newer. The installed extension can check and
preview an unsaved program without a global Node.js, npm or LLVM installation.

## First program

1. Install `elyn-language.vsix` with **Extensions → … → Install from VSIX**.
2. Press **Ctrl+Shift+P** and choose **ELYN: New Program**. You can also
   open [welcome.elyn](../examples/welcome.elyn).
3. Click **▶ Run Preview** in the editor title. **Output → ELYN** shows the
   result. You can edit and run again without saving.
4. Save as `hello.elyn`. The status bar language should be **ELYN**.

Try this program.

```elyn
fn main() -> i32 {
    let answer: i32 = twice(21);
    println("Hello from ELYN!");
    println(answer);
    return 0;
}

fn twice(n: i32) -> i32 {
    return n * 2;
}
```

Expected program output

```text
Hello from ELYN!
42
```

Hover over `twice` to see the signature or press **F12** to follow the call.
Change `answer` in the second print to `missing`. The editor underlines the
unknown name and shows the first compiler error in **Problems**. Correct it
and the error clears. Use **Ctrl+Space** for scoped names and snippets,
**Ctrl+Shift+O** for the function outline and **Ctrl+/** for line comments.

## Commands

| Command | What it does |
| --- | --- |
| ELYN: New Program | Creates an untitled ELYN document |
| ELYN: Check File | Checks the active text and shows the first diagnostic |
| ELYN: Run Preview | Evaluates the checked integer program with bounded execution |
| ELYN: Show LLVM IR | Opens the generated host IR in a neighboring editor |
| ELYN: Build Executable | Asks where to save a standalone native program |
| ELYN: Run Native | Compiles, links and executes the current text in a temporary directory |

**Preview** evaluates the checked AST using exact integers. It does not run
C functions, dereference pointers or emulate a kernel. It stops after one
million steps, one million UTF-16 output units or 100 nested calls. It has
no access to the program's host memory. For a kernel source use **Check File**
and the [kernel build and QEMU commands](../kernel-demo/README.md).

**Native commands** require a trusted workspace, Clang and the host's C
development tools. Only run code you trust. Configure the absolute LLVM
`bin` folder using the user setting `elyn.llvmBin` or the environment variable
`ELYN_LLVM_BIN`. In a trusted checkout, the extension also checks the pinned
repository toolchain under `.tools`, then PATH. See [setup](toolchain.md).
The compiler emits LLVM IR and Clang links it with a small console entry.
The executable needs the platform C runtime and no JavaScript engine.
The run command has a ten-second timeout and a 1 MiB captured output limit.
If Windows Application Control blocks a tool or executable, leave the policy
intact and use preview for integer programs.

The host entry prints the signed result of `main` when no `println` executes.
When a print executes, only the requested lines appear. Successful console
programs exit with status zero. C helpers and boot hooks need the separate
object/link workflow. This extension provides single-file language support.
It has no step debugger, package resolver or cross-file navigation.

## Build from the repository

Use the [pinned toolchain](toolchain.md). In PowerShell replace `npm` with
`npm.cmd`. Packaging invokes the pinned VSCE CLI via npm and may need network
access on the first run.

```sh
npm ci --ignore-scripts
npm run vscode:package
code --install-extension build/elyn-language.vsix
code examples/welcome.elyn
```

For an editor integration test, run `npm run vscode:test` on a machine with
VS Code. Set `ELYN_CODE` to the desktop executable if needed. The script uses
an isolated profile and exercises editing, diagnostics, navigation and preview.
Set `ELYN_EXTENSION_PATH` to an installed extension directory to test those
files instead of the staged extension.

The same workflow is available from a terminal after `npm run build`.

```sh
node dist/cli/main.js check examples/welcome.elyn
node dist/cli/main.js preview examples/welcome.elyn
node dist/cli/main.js run examples/welcome.elyn
node dist/cli/main.js build examples/welcome.elyn --emit exe -o welcome.exe
```

Run the result with `.\welcome.exe` on Windows or `./welcome.exe` on Linux.
The output format follows the host. A filename extension does not select
a cross-compilation target.
