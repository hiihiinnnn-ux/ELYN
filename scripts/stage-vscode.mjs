import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = join(root, "build", "vscode");
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
for (const name of ["package.json", "README.md", "elyn.tmLanguage.json", "language-configuration.json", "snippets.json"]) {
  copyFileSync(join(root, "editor", "vscode", name), join(output, name));
}
for (const folder of ["compiler", "editor/vscode"]) {
  const target = join(output, "dist", folder);
  const source = join(root, "dist", folder);
  mkdirSync(target, { recursive: true });
  for (const file of readdirSync(source)) {
    if (/\.c?js$/.test(file)) copyFileSync(join(source, file), join(target, file));
  }
}
writeFileSync(join(output, "dist/package.json"), '{"type":"module"}\n');
console.log("ELYN extension staged in " + output);
