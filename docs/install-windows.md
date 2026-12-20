# Download and install ELYN on Windows

Created by **Ali Raed / EL Ecosystem**.

Open [GitHub Releases](https://github.com/hiihiinnnn-ux/ELYN/releases/latest)
and select the Windows x64 installer or portable ZIP. The release packages
include their own Node.js runtime; global Node.js/npm and a source checkout
are not required for normal compiler use.

## Installer

Run `ELYN-v0.0.1-windows-x64-setup.exe`. It installs beneath your user profile
and can add ELYN to your user PATH. Open a new terminal after installation:

```powershell
elyn --version
elyn check C:\path\to\hello.elyn
New-Item -ItemType Directory -Force build | Out-Null
elyn build C:\path\to\hello.elyn --emit llvm -o build/hello.ll
```

Save source in a project directory outside the installation folder. Use
Windows Settings → Apps → ELYN to uninstall. The PATH entry is removed only
when this installer added it; pre-existing entries are retained. Downloaded
LLVM caches and generated example artifacts can remain for separate cleanup.
The installer is unsigned; the release does not claim a code-signing identity.

## Portable ZIP

Extract the complete ZIP into a directory you own. Keep `runtime/`, `dist/`,
`package.json` and the `.cmd` launchers together. From that directory:

```powershell
.\elyn.cmd --version
.\elyn.cmd check examples/answer.elyn
New-Item -ItemType Directory -Force build | Out-Null
.\elyn.cmd build examples/answer.elyn --emit llvm -o build/answer.ll
```

Portable mode does not modify PATH or the registry.

## Native tools

To emit native objects, run `elyn-setup-llvm.cmd` (or `./elyn-setup-llvm.cmd`
in the portable folder). The initial LLVM download is about 943 MB and takes
several GB extracted. The existing setup script verifies its pinned checksum
and writes beneath the installation's `.tools/` directory.

Windows executable linking additionally needs Microsoft C++ build tools and
a Windows SDK. Then `elyn-example.cmd` builds, links and executes the bundled
`answer.elyn` and verifies `42`. This command uses the bundled Node runtime.
It writes example artifacts into the package's `build/`, and does not build a
different editor file. See the source tutorial for custom-file linking steps.

The compiler requires no Node.js installation; its generated programs also
require no Node.js. The example's C harness uses the platform C runtime.

## بالعربي

ملف **setup.exe** ينصّب المترجم للمستخدم الحالي، ويتيح إضافة أمر `elyn`
إلى PATH. ملف **ZIP** يعمل بعد فك الضغط باستخدام `./elyn.cmd` بدون تنصيب.
الحزمتان تضمان بيئة تشغيل المترجم، فلا تحتاج Node.js أو npm للفحص وإخراج
LLVM النصي. بناء Native يحتاج LLVM وأدوات C++ بشكل منفصل.

[الدليل الكامل بالعربي](tutorials/windows-vscode.ar.md) يشرح كتابة أول
برنامج وVS Code وGitHub. أوامر `npm` فيه تخص البناء من المصدر؛ عند استخدام
الحزمة استبدل أمر المترجم `node dist/cli/main.js` بـ`elyn`، ولا تنفذ أوامر
بناء المترجم أو مهام VS Code الخاصة بالمصدر بدون source checkout.
