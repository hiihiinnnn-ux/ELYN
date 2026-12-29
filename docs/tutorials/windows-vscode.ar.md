# تنصيب ELYN واستخدامها على Windows وVS Code

للنسخة الحديثة M4، نفّذ الأوامر التالية من مجلد المشروع بعد تثبيت Node.js وnpm.

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run vscode:package
code --install-extension build/elyn-language.vsix
code examples/welcome.elyn
```

اضغط زر التشغيل في المحرر لمعاينة البرنامج. تظهر النتيجة في **Output → ELYN**.
لإنشاء ملف جديد اضغط **Ctrl+Shift+P** واختر **ELYN: New Program**.
لبناء ملف تنفيذي اختر **ELYN: Build Executable** بعد إعداد Clang.
تدعم الإضافة الإكمال التلقائي وعرض الأخطاء أثناء الكتابة والانتقال إلى التعريف
بمفتاح **F12**. راجع [دليل الإضافة](../vscode.md) للتفاصيل.

**المؤلف: Ali Raed — EL Ecosystem.** هذا الدليل يشرح النسخة M0 وأوامرها
الموجودة فعلياً. افتح مجلد المستودع نفسه داخل VS Code؛ الأوامر أدناه تبدأ
من جذر `ELYN`، وتُنفّذ في PowerShell.

## 1. المتطلبات

| الأداة | المطلوب |
| --- | --- |
| Windows | جهاز x64 |
| Node.js | `26.13.0` كما في `.node-version` |
| npm | `12.2.1` كما في `package.json` |
| Git | لاستنساخ المستودع وحفظ التغييرات |
| VS Code | محرر وTerminal، مع إضافة اختيارية في M4 |
| LLVM | `21.1.8` عند إخراج Native objects أو تشغيل الاختبارات الكاملة |
| أدوات C++ وWindows SDK | عند ربط الملف التنفيذي Native على Windows |

المصادر الرسمية: [Node.js بالإصدار المحدد](https://nodejs.org/download/release/v26.13.0/)،
[Git for Windows](https://git-scm.com/downloads/win)،
[VS Code](https://code.visualstudio.com/download)،
[تنصيب أدوات Microsoft C++](https://learn.microsoft.com/en-us/cpp/build/vscpp-step-0-installation).
من Visual Studio Installer اختر **Desktop development with C++** وتأكد من
تضمين MSVC x64/x86 وWindows SDK. يمكن استخدام Build Tools بدون تثبيت
Visual Studio IDE كاملاً.

بعد تثبيت Node.js افتح Terminal جديداً وتحقق من النسخ:

```powershell
node --version
npm.cmd --version
```

إذا كانت نسخة npm مختلفة، بعد اختيار Node المطلوب نفّذ:

```powershell
npm.cmd install --global npm@12.2.1 --ignore-scripts
```

## 2. تنزيل المشروع وفتحه

```powershell
git clone https://github.com/hiihiinnnn-ux/ELYN.git
cd ELYN
code .
```

إذا لم يتوفر أمر `code`، افتح VS Code ثم **File → Open Folder** واختر
مجلد `ELYN`. افتح Terminal من **Terminal → New Terminal**.

## 3. تجهيز المترجم

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run build
```

الأمر الثاني يُنشئ `dist/cli/main.js`. TypeScript هنا تنفّذ المترجم؛ الكود
المكتوب بلغتنا لا يتحول إلى JavaScript. يمكن إكمال الخطوات 4 و5 بدون LLVM.

## 4. كتابة أول ملف

أنشئ الملف `examples/hello.elyn` واحفظه بـUTF-8:

```elyn
fn main() -> i32 {
    let a: i32 = 6;
    let b: i32 = 7;
    return a * b;
}
```

في M0 توجد دالة واحدة `main`، ومتغيرات `i32` ثابتة بعد تعريفها، وحسابات
`+` و`-` و`*`. نهاية كل تعليمة تحتاج `;`. لا توجد `print` أو سلاسل نصية
أو تعليقات أو دوال إضافية في هذه النسخة؛ C harness المرفق هو الذي يطبع
القيمة المعادة. عند فتح الملف في VS Code يمكن إبقاء وضعه **Plain Text**.

## 5. الفحص وإخراج LLVM

```powershell
node dist/cli/main.js check examples/hello.elyn
New-Item -ItemType Directory -Force build | Out-Null
node dist/cli/main.js build examples/hello.elyn --emit llvm -o build/hello.ll
```

الرسالة المتوقعة عند نجاح الفحص هي `examples/hello.elyn: OK`. ملف
`build/hello.ll` نص LLVM IR، وليس ملفاً تنفيذياً. يجب إنشاء مجلد الإخراج
قبل البناء. إذا تغيرت ملفات المترجم TypeScript، أعد `npm.cmd run build`.

## 6. تجهيز LLVM وتشغيل مثال Native

بعد تثبيت أدوات C++ وWindows SDK، شغّل سكربت المشروع المحلي:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-llvm.ps1
npm.cmd run verify
node scripts/verify-example.mjs
.\build\answer.exe
```

تنزيل LLVM الأول يبلغ نحو **943 MB** ويتطلب عدة GB متاحة للاستخراج.
السكربت يتحقق من SHA-256 ويضع الأدوات في `.tools/` بدون تغيير PATH العام.
أمر ExecutionPolicy هنا يخص عملية PowerShell الجديدة ولا يغيّر سياسة
الجهاز الدائمة. أمر `verify` يفحص نسخ الأدوات ويشغّل الاختبارات الكاملة.

`verify-example.mjs` يبني ويشغّل **`examples/answer.elyn` المرفق**، وليس
الملف المفتوح في المحرر، ويؤكد أن خرجه `42` ثم سطر جديد. الملف التنفيذي
`build/answer.exe` يعمل بدون Node.js. يستخدم الـC harness مكتبة C الخاصة
بالمنصة لطباعة النتيجة.

## 7. بناء الملف الذي كتبته وتشغيله

لبناء **`examples/hello.elyn`** نفسه بعد تجهيز LLVM:

```powershell
New-Item -ItemType Directory -Force build | Out-Null
node dist/cli/main.js build examples/hello.elyn --emit obj -o build/hello.o
$llvm = '.\.tools\clang+llvm-21.1.8-x86_64-pc-windows-msvc\bin'
& "$llvm\clang.exe" examples/harness.c build/hello.o -o build/hello.exe
.\build\hello.exe
```

المثال كما هو مكتوب يعيد `42` ويطبعها الـharness. جرّب تغيير `7` إلى `9`،
احفظ الملف، ثم أعد إصدار الـobject والربط والتشغيل؛ النتيجة المتوقعة `54`.

## 8. المهام الجاهزة داخل VS Code

بعد `npm.cmd ci --ignore-scripts`، افتح ملف `.elyn` محفوظاً داخل هذا
المستودع. من **Terminal → Run Task** اختر:

| المهمة | ما تفعله |
| --- | --- |
| `ELYN: Check current file` | تبني المترجم ثم تفحص الملف المفتوح؛ وهي مهمة البناء الافتراضية لـ`Ctrl+Shift+B` |
| `ELYN: Emit LLVM current file` | تكتب `build/<اسم الملف>.ll` بدون الحاجة إلى LLVM مثبت |
| `ELYN: Emit native object current file` | تكتب `build/<اسم الملف>.o`؛ تحتاج LLVM |
| `ELYN: Run bundled native example` | تبني وتشغّل `examples/answer.elyn`؛ تحتاج LLVM وأدوات الربط |

المهام الخاصة بالملف الحالي تستخدم اسم الملف دون الامتداد داخل `build/`؛
ملفان بالاسم نفسه في مجلدين مختلفين سيستخدمان اسم الإخراج نفسه. تعمل هذه
المهام مع مسارات تحتوي فراغات، وتستخدم process arguments لتمرير اسم الملف.
أخطاء المصدر بالشكل `file:line:column: error: message` تظهر في **Problems**.
هذه مهام للمترجم، وليست إضافة لغة أو مصحح أخطاء Native.

## 9. رفع برنامجك على GitHub

على نسخة تملك صلاحية الرفع إليها، بعد إنشاء `hello.elyn`:

```powershell
git switch -c feat/my-first-elyn
git add examples/hello.elyn
git commit -m "Add my first ELYN program"
git push -u origin feat/my-first-elyn
```

سجّل الدخول إلى GitHub بالطريقة المعتادة ثم افتح Pull Request. عند عدم
امتلاك صلاحية الرفع، أنشئ fork واستنسخ نسختك. ارفع ملفات المصدر والتوثيق؛
`node_modules/` و`.tools/` و`build/` مستثناة من Git. ملفات `.elyn` تُحفظ
مثل أي مصدر؛ تشغيلها يتم بالمترجم، وفحوصات المشروع تعمل عبر GitHub Actions.

## 10. مشاكل شائعة

| الحالة | الإجراء |
| --- | --- |
| لا يوجد `dist/cli/main.js` | نفّذ `npm.cmd run build` من جذر المستودع |
| PowerShell يمنع `npm.ps1` | استخدم `npm.cmd` كما في الدليل |
| LLVM tool was not found | أكمل سكربت الإعداد أو اضبط `ELYN_LLVM_BIN` لمسار `bin` الصحيح |
| يطلب `verify` نسخة أدوات أخرى | طابق `.node-version` و`toolchain.lock.json`؛ لا تتجاوز فشل الفحص |
| فشل الربط بسبب SDK أو المكتبات | أكمل أدوات C++ وWindows SDK، ثم جرّب x64 Developer PowerShell |
| الإخراج داخل مجلد غير موجود | أنشئ المجلد أولاً بـ`New-Item` |
| Windows يمنع تشغيل EXE | راجع سياسة الجهاز أو استخدم نتائج CI؛ لا تعطّل حماية الجهاز من أجل المثال |
| يظهر مصدر LLVM بدل برنامج يعمل | استخدمت `--emit llvm`؛ لإخراج EXE اتبع خطوة الـobject والربط |

تفاصيل إضافية: [اللغة](../language.md)، [الأدوات](../toolchain.md)،
[التحقق](../verification.md)، [English guide](windows-vscode.en.md)،
[VS Code Tasks الرسمي](https://code.visualstudio.com/docs/debugtest/tasks).
