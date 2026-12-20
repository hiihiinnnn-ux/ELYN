ELYN — Windows x64
Created by Ali Raed / EL Ecosystem

The installer and portable ZIP include the compiled ELYN CLI and a private
Node.js runtime. No global Node.js, npm, Git or source build is needed to use
check or emit LLVM IR. The bundled runtime is used only by the compiler;
generated native programs do not require Node.js.

INSTALLER
Run the setup EXE. It installs for the current user without requiring admin.
The optional user-PATH task lets new terminals find the elyn command.
Close and reopen your terminal after installing.

PORTABLE ZIP
Extract the entire ZIP to a folder you own. Keep runtime/, dist/, package.json
and the launchers together. In PowerShell in that folder, use .\elyn.cmd.
Portable mode does not change PATH or the registry.

FIRST PROGRAM
Save this as hello.elyn in your own project folder:

fn main() -> i32 {
    let value: i32 = 6 * 7;
    return value;
}

Installed (new terminal, when PATH was selected):
  elyn --version
  elyn check hello.elyn
  mkdir build
  elyn build hello.elyn --emit llvm -o build/hello.ll

Portable (PowerShell from the extracted folder):
  .\elyn.cmd --version
  .\elyn.cmd check examples/answer.elyn
  mkdir build
  .\elyn.cmd build examples/answer.elyn --emit llvm -o build/answer.ll

NATIVE TOOLS
LLVM and the Microsoft C++ tools/Windows SDK are separate dependencies.
Run elyn-setup-llvm.cmd to download the checksum-pinned LLVM 21.1.8 archive
(about 943 MB, several GB extracted). If using portable mode in PowerShell,
prefix the command with .\. The toolchain is stored in this package's .tools/.
The full source verification command npm run verify belongs to a source
checkout; npm and development dependencies are not included in this package.

After installing Microsoft C++ build tools and a Windows SDK, and completing
the LLVM setup, elyn-example.cmd builds and runs the bundled answer example
and asserts exactly 42 followed by a newline. It writes generated artifacts
inside this installation's build/ directory. It does not build an arbitrary
currently open file. Full source/native usage is documented in docs/.

Keep your own projects outside the installation directory.

UNINSTALL
Use Windows Settings > Apps > ELYN. The uninstaller removes its own PATH entry
only when the installer added it; pre-existing PATH entries are preserved.
Downloaded LLVM caches and generated example artifacts may remain beneath the
installation folder. Remove those separately if you no longer need them.

PACKAGE NOTES
This release targets Windows x64 and the implemented M0 language subset.
It does not provide a kernel, pointers, structs or a VS Code language server.
The installer is unsigned; no code-signing identity is claimed.
The bundled Node.js runtime license is provided in runtime/NODE-LICENSE.txt.

Source, documentation and updates:
https://github.com/hiihiinnnn-ux/ELYN
