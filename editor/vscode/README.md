# ELYN Language for VS Code

ELYN is an experimental systems language created by **Ali Raed**.
The extension includes the compiler front end, an integer preview and LLVM IR emission.

Open a `.elyn` file or run **ELYN: New Program** from the Command Palette.
Click the play button to preview the current editor text, including unsaved changes.

```elyn
fn main() -> i32 {
    println("Hello from ELYN!");
    println(6 * 7);
    return 0;
}
```

Use **ELYN: Check File**, hover, completions, F12 and the Outline view while editing.
Type `main`, `fn`, `while` or `println` and choose a snippet to get started.

**ELYN: Run Preview** uses bounded integer evaluation and reports the result in
Output → ELYN. It cannot call C functions or access memory.
**ELYN: Show LLVM IR** opens the host IR beside the source.

**ELYN: Build Executable** and **ELYN: Run Native** require a trusted workspace,
Clang and host development libraries. Set `elyn.llvmBin` to the absolute LLVM bin
directory if Clang is unavailable on PATH. The native commands compile and link
the active text, so run them only on code you trust. For C providers and the
freestanding kernel use the repository's separate object and kernel build steps.

[Language and setup](https://github.com/hiihiinnnn-ux/ELYN)
