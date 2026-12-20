import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveLLVMTool, runTool } from '../dist/compiler/toolchain.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const build = join(root, 'build');
const cli = join(root, 'dist/cli/main.js');
const input = join(root, 'examples/answer.elyn');
const llvm = join(build, 'answer.ll');
const object = join(build, 'answer.o');
const executable = join(build, process.platform === 'win32' ? 'answer.exe' : 'answer');
try {
  mkdirSync(build, { recursive: true });
  for (const args of [['check', input], ['build', input, '--emit', 'llvm', '-o', llvm],
    ['build', input, '--emit', 'obj', '-o', object]]) {
    process.stdout.write(runTool(process.execPath, [cli, ...args]));
  }
  runTool(resolveLLVMTool('llvm-as'), [llvm, '-o', join(build, 'answer.bc')]);
  runTool(resolveLLVMTool('opt'), ['-passes=verify', '-disable-output', join(build, 'answer.bc')]);
  runTool(resolveLLVMTool('clang'), [join(root, 'examples/harness.c'), object, '-o', executable]);
  const output = runTool(executable, []);
  if (output.replaceAll('\r\n', '\n') !== '42\n') throw new Error(`Expected "42\\n", got ${JSON.stringify(output)}`);
  process.stdout.write(output);
  writeFileSync(join(build, 'native-example.json'), JSON.stringify({
    status: 'passed', platform: process.platform, arch: process.arch,
    expected: '42\n', output: output.replaceAll('\r\n', '\n'),
  }, null, 2) + '\n');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
