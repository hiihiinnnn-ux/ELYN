import { readFileSync } from 'node:fs';
import { resolveLLVMTool, runTool } from '../dist/compiler/toolchain.js';

const lock = JSON.parse(readFileSync(new URL('../toolchain.lock.json', import.meta.url), 'utf8'));
try {
  if (process.versions.node !== lock.node) throw new Error(`Node ${lock.node} required; found ${process.versions.node}`);
  const npmPath = process.env.npm_execpath;
  if (!npmPath) throw new Error('Run this check with npm run toolchain:check');
  const npm = runTool(process.execPath, [npmPath, '--version']).trim();
  if (npm !== lock.npm) throw new Error(`npm ${lock.npm} required; found ${npm}`);
  const ts = JSON.parse(readFileSync(new URL('../node_modules/typescript/package.json', import.meta.url), 'utf8')).version;
  if (ts !== lock.typescript) throw new Error(`TypeScript ${lock.typescript} required; found ${ts}`);
  console.log(`Node ${process.versions.node}, npm ${npm}, TypeScript ${ts}`);
  for (const tool of ['llvm-as', 'opt', 'llc', 'clang', 'llvm-nm', 'llvm-readobj', 'ld.lld', 'llvm-objdump']) {
    const path = resolveLLVMTool(tool);
    const version = runTool(path, ['--version']);
    const found = /(?:LLVM version|clang version|LLD) (\d+\.\d+\.\d+)/.exec(version)?.[1];
    if (found !== lock.llvm) throw new Error(`${tool}: LLVM ${lock.llvm} required; found ${found ?? version.trim()}`);
    console.log(`${tool}: ${found} (${path})`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
