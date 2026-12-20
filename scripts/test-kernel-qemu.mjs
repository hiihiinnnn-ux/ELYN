import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
let directory = join(root, 'build/kernel-demo');
let qemu = process.env.ELYN_QEMU ?? 'qemu-system-i386';
for (let index = 2; index < process.argv.length; index += 2) {
  const value = process.argv[index + 1];
  if (!value) throw new Error('Usage: node scripts/test-kernel-qemu.mjs [--out-dir DIRECTORY] [--qemu EXECUTABLE]');
  if (process.argv[index] === '--out-dir') directory = resolve(value);
  else if (process.argv[index] === '--qemu') qemu = value;
  else throw new Error(`Unknown option: ${process.argv[index]}`);
}
const cases = [];
let qemuVersion;
try {
  const version = spawnSync(qemu, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 10_000 });
  if (version.error || version.status !== 0) throw new Error(`QEMU is unavailable: ${version.error?.message ?? version.stderr}. Install qemu-system-x86 or set ELYN_QEMU.`);
  qemuVersion = version.stdout.split(/\r?\n/)[0];
  const build = JSON.parse(readFileSync(join(directory, 'build-report.json'), 'utf8'));
  if (build.target !== 'i686-none-elf' || build.levels?.map(level => level.optimization).join(',') !== 'O0,O2') throw new Error('Build both O0 and O2 kernel images first');
  for (const level of build.levels) {
    if (level.variants.map(variant => variant.variant).join(',') !== 'normal,panic') throw new Error('Expected normal and panic images at each level');
    for (const variant of level.variants) {
      const image = resolve(directory, variant.image);
      const expectedPath = join(directory, level.optimization, variant.variant === 'normal' ? 'kernel.elf' : 'kernel-panic.elf');
      if (image !== expectedPath) throw new Error('Unexpected kernel image path in build report');
      const logPath = join(directory, level.optimization, `qemu-${variant.variant}.log`);
      // Remove only our stale log file; QEMU otherwise appends to debugcon files.
      writeFileSync(logPath, '');
      const expected = variant.variant === 'normal' ? 'ELYN\n732803074\n16384\n42\n' : '!13\n';
      const expectedStatus = variant.variant === 'normal' ? 85 : 27;
      const args = ['-accel', 'tcg', '-machine', 'pc', '-m', '32M', '-display', 'none',
        '-monitor', 'none', '-serial', 'none', '-net', 'none', '-no-reboot', '-no-shutdown',
        '-kernel', image, '-debugcon', `file:${logPath}`,
        '-global', 'isa-debugcon.iobase=0xe9', '-device', 'isa-debug-exit,iobase=0xf4,iosize=0x04'];
      const result = spawnSync(qemu, args, { encoding: 'utf8', windowsHide: true, timeout: 15_000, maxBuffer: 1024 * 1024 });
      const output = existsSync(logPath) ? readFileSync(logPath, 'utf8').replaceAll('\r\n', '\n') : '';
      const passed = !result.error && result.status === expectedStatus && output === expected;
      cases.push({ optimization: level.optimization, variant: variant.variant, passed,
        exitStatus: result.status, expectedStatus, output, expected, error: result.error?.message ?? result.stderr.trim(), command: [qemu, ...args] });
      console.log(`${passed ? 'PASS' : 'FAIL'} ${level.optimization} ${variant.variant}: QEMU status ${result.status}`);
      process.stdout.write(output);
      if (!passed) console.error(result.error?.message ?? result.stderr);
    }
  }
  if (cases.length !== 4 || cases.some(test => !test.passed)) throw new Error('Kernel QEMU boot acceptance failed');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (existsSync(directory)) {
    writeFileSync(join(directory, 'qemu-report.json'), JSON.stringify({
      status: cases.length === 4 && cases.every(test => test.passed) ? 'passed' : 'failed',
      qemuVersion: qemuVersion ?? null, accelerator: 'tcg', platform: process.platform,
      cases, bootTested: cases.length > 0,
    }, null, 2) + '\n');
  }
}
