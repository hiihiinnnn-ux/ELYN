import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { verifyKernelImage } from "../compiler/kernel-image.js";
import { resolveTarget } from "../compiler/targets.js";
import { resolveLLVMTool, runTool } from "../compiler/toolchain.js";
import { root } from "./helpers.js";

let dir: string;
before(() => {
  dir = mkdtempSync(join(tmpdir(), "ELYN kernel image "));
  runTool(process.execPath, [join(root, "scripts/build-kernel.mjs"), "--out-dir", dir]);
});
after(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

test("freestanding layout matches the pinned Clang target probe", () => {
  const source = join(dir, "probe.c");
  writeFileSync(source, "int sample(int value) { return value + 1; }\n");
  const probe = runTool(resolveLLVMTool("clang"), ["--target=i686-unknown-none-elf", "-ffreestanding", "-S", "-emit-llvm", source, "-o", "-"]);
  assert.equal(/target datalayout = "([^"]+)"/.exec(probe)?.[1], resolveTarget("i686-none-elf").dataLayout);
});

test("real linked O0/O2 normal and panic images satisfy the kernel boot contract", () => {
  const report = JSON.parse(readFileSync(join(dir, "build-report.json"), "utf8")) as {
    bootTested: boolean; levels: { optimization: string; variants: { image: string }[] }[];
  };
  assert.equal(report.bootTested, false, "static build must not claim a QEMU boot");
  assert.deepEqual(report.levels.map(level => level.optimization), ["O0", "O2"]);
  for (const level of report.levels) {
    assert.equal(level.variants.length, 2);
    for (const variant of level.variants) {
      const image = join(dir, variant.image);
      const symbols = runTool(resolveLLVMTool("llvm-nm"), ["--defined-only", image]);
      const imports = runTool(resolveLLVMTool("llvm-nm"), ["--undefined-only", image]);
      const info = verifyKernelImage(readFileSync(image), symbols, imports);
      assert.equal(info.format, "ELF32-i386");
      assert.equal(info.stackBytes, 16384);
      assert.ok(info.multibootOffset < 8192);
    }
  }
});

test("kernel image validation rejects corrupt headers, unsafe mappings and runtime imports", () => {
  const image = join(dir, "O0/kernel.elf");
  const bytes = readFileSync(image);
  const symbols = runTool(resolveLLVMTool("llvm-nm"), ["--defined-only", image]);
  const info = verifyKernelImage(bytes, symbols, "");
  const checksum = Buffer.from(bytes);
  checksum.writeUInt32LE((checksum.readUInt32LE(info.multibootOffset + 8) + 1) >>> 0, info.multibootOffset + 8);
  assert.throws(() => verifyKernelImage(checksum, symbols, ""), /Multiboot checksum mismatch/);
  const machine = Buffer.from(bytes);
  machine.writeUInt16LE(62, 18);
  assert.throws(() => verifyKernelImage(machine, symbols, ""), /static i386 executable/);
  const writableCode = Buffer.from(bytes);
  writableCode.writeUInt32LE(7, writableCode.readUInt32LE(28) + 24);
  assert.throws(() => verifyKernelImage(writableCode, symbols, ""), /writable executable/);
  const oversized = Buffer.from(bytes);
  oversized.writeUInt32LE(0x100001, oversized.readUInt32LE(28) + 20);
  assert.throws(() => verifyKernelImage(oversized, symbols, ""), /reserved 1 to 2 MiB/);
  const entry = Buffer.from(bytes);
  entry.writeUInt32LE(0, 24);
  assert.throws(() => verifyKernelImage(entry, symbols, ""), /entry is not inside executable memory/);
  assert.throws(() => verifyKernelImage(bytes, symbols, "U malloc\n"), /unresolved symbols/);
  assert.throws(() => verifyKernelImage(bytes, symbols.replace("elyn_page_alloc", "missing"), ""), /missing ELYN symbol elyn_page_alloc/);
  assert.throws(() => verifyKernelImage(bytes, symbols.replace(/^\w+ (\w) arch_frame_bitmap/m, "00200000 $1 arch_frame_bitmap"), ""),
    /allocator state/);
  assert.throws(() => verifyKernelImage(bytes.subarray(0, 20), symbols, ""), /truncated ELF header/);
});
