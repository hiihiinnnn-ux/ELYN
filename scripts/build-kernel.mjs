import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveLLVMTool, runTool } from '../dist/compiler/toolchain.js';
import { verifyKernelImage } from '../dist/compiler/kernel-image.js';

const root = fileURLToPath(new URL('../', import.meta.url));
let output = join(root, 'build/kernel-demo');
for (let index = 2; index < process.argv.length; index += 2) {
  if (process.argv[index] !== '--out-dir' || !process.argv[index + 1]) throw new Error('Usage: node scripts/build-kernel.mjs [--out-dir DIRECTORY]');
  output = resolve(process.argv[index + 1]);
}
const cli = join(root, 'dist/cli/main.js');
const source = join(root, 'kernel-demo/kernel.elyn');
const arch = join(root, 'kernel-demo/arch/i686');
const report = { target: 'i686-none-elf', llvm: {}, bootTested: false, levels: [] };
try {
  mkdirSync(output, { recursive: true });
  const requiredVersion = JSON.parse(readFileSync(join(root, 'toolchain.lock.json'), 'utf8')).llvm;
  for (const tool of ['llvm-as', 'opt', 'llc', 'clang', 'ld.lld', 'llvm-nm', 'llvm-objdump']) {
    const path = resolveLLVMTool(tool);
    const banner = runTool(path, ['--version']);
    const version = /(?:LLVM version|clang version|LLD) (\d+\.\d+\.\d+)/.exec(banner)?.[1];
    if (version !== requiredVersion) throw new Error(`${tool}: LLVM ${requiredVersion} required; found ${version ?? banner.trim()}`);
    report.llvm[tool] = { path, version };
  }
  const ir = join(output, 'kernel.ll');
  const bc = join(output, 'kernel.bc');
  process.stdout.write(runTool(process.execPath, [cli, 'check', source]));
  process.stdout.write(runTool(process.execPath, [cli, 'build', source, '--emit', 'llvm', '--target', 'i686-none-elf', '-o', ir]));
  process.stdout.write(runTool(process.execPath, [cli, 'build', source, '--emit', 'obj', '--target', 'i686-none-elf', '-o', join(output, 'cli-kernel.o')]));
  runTool(resolveLLVMTool('llvm-as'), [ir, '-o', bc]);
  runTool(resolveLLVMTool('opt'), ['-passes=verify', '-disable-output', bc]);
  for (const level of ['O0', 'O2']) {
    const dir = join(output, level);
    mkdirSync(dir, { recursive: true });
    const optimized = join(dir, 'kernel.bc');
    const object = join(dir, 'kernel.o');
    const hardware = join(dir, 'debug.o');
    runTool(resolveLLVMTool('opt'), [`-passes=default<${level}>`, bc, '-o', optimized]);
    runTool(resolveLLVMTool('opt'), ['-passes=verify', '-disable-output', optimized]);
    runTool(resolveLLVMTool('llc'), [`-O=${level[1]}`, '-filetype=obj', '-relocation-model=static',
      '-mtriple=i686-unknown-none-elf', '-mattr=-mmx,-sse,-sse2,-x87', optimized, '-o', object]);
    runTool(resolveLLVMTool('clang'), ['--target=i686-unknown-none-elf', '-std=c11', `-${level}`, '-Wall', '-Wextra', '-Werror',
      '-ffreestanding', '-fno-builtin', '-fno-stack-protector', '-fno-pic', '-fno-pie', '-fno-exceptions',
      '-fno-unwind-tables', '-fno-asynchronous-unwind-tables', '-mno-mmx', '-mno-sse', '-mno-sse2', '-msoft-float',
      '-c', join(arch, 'debug.c'), '-o', hardware]);
    const variants = [];
    for (const variant of ['normal', 'panic']) {
      const boot = join(dir, `boot-${variant}.o`);
      const image = join(dir, variant === 'normal' ? 'kernel.elf' : 'kernel-panic.elf');
      const defines = variant === 'panic' ? ['-DKERNEL_PANIC_TEST=1'] : [];
      runTool(resolveLLVMTool('clang'), ['--target=i686-unknown-none-elf', ...defines, '-c', join(arch, 'boot.S'), '-o', boot]);
      runTool(resolveLLVMTool('ld.lld'), ['-m', 'elf_i386', '-static', '--no-undefined', '-T', join(arch, 'linker.ld'),
        boot, object, hardware, '-o', image]);
      const symbols = runTool(resolveLLVMTool('llvm-nm'), ['--defined-only', image]);
      const imports = runTool(resolveLLVMTool('llvm-nm'), ['--undefined-only', image]);
      const metadata = verifyKernelImage(readFileSync(image), symbols, imports);
      const disassembly = runTool(resolveLLVMTool('llvm-objdump'), ['-d', image]);
      const opcodes = [...disassembly.matchAll(/^\s*[0-9a-f]+:\s+(?:[0-9a-f]{2}\s+)+([a-z][a-z0-9.]*)/gm)].map(match => match[1]);
      if (/%(?:xmm|ymm|zmm|mm)[0-9]/.test(disassembly) || opcodes.some(op => op.startsWith('f') || op === 'syscall' || op === 'sysenter')) {
        throw new Error(`${image}: unexpected SIMD/FPU or hosted syscall instruction`);
      }
      writeFileSync(join(dir, `${variant}-symbols.txt`), symbols);
      writeFileSync(join(dir, `${variant}-disassembly.txt`), disassembly);
      variants.push({ variant, image: relative(output, image).replaceAll('\\', '/'), ...metadata, undefinedSymbols: [] });
      console.log(`${level} ${variant}: verified ELF32/i386, Multiboot, 16 KiB stack, no imports`);
    }
    report.levels.push({ optimization: level, variants });
  }
  writeFileSync(join(output, 'build-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('Kernel image build passed. Boot has not been tested by this command.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
