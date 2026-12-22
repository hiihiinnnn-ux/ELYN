#!/usr/bin/env node
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { check, compile } from "../compiler/index.js";
import { resolveLLVMTool, runTool } from "../compiler/toolchain.js";
import { resolveTarget } from "../compiler/targets.js";

const usage = `ELYN M3 (experimental) - created by Ali Raed
Usage:
  elyn --version
  elyn check <file>
  elyn build <file> --emit llvm -o <output.ll>
  elyn build <file> --emit obj -o <output.o>
  Optional build target: --target host|i686-none-elf (default: host)
`;

function main(args: string[]): void {
  if (args.length === 1 && args[0] === "--version") {
    const metadata = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };
    process.stdout.write(`ELYN ${metadata.version}\n`);
    return;
  }
  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
    process.stdout.write(usage);
    return;
  }
  const [command, filename, ...options] = args;
  if ((command !== "check" && command !== "build") || !filename || filename.startsWith("-")) {
    throw new Error(usage.trimEnd());
  }
  let emit: "llvm" | "obj" | undefined;
  let output: string | undefined;
  let targetName: string | undefined;
  if (command === "check") {
    if (options.length !== 0) throw new Error("'check' does not accept options\n" + usage);
  } else {
    for (let i = 0; i < options.length; i += 2) {
      const option = options[i];
      const value = options[i + 1];
      if (!value || value.startsWith("-")) throw new Error(`missing value for '${option}'\n${usage}`);
      if (option === "--emit" && emit === undefined && (value === "llvm" || value === "obj")) emit = value;
      else if (option === "-o" && output === undefined) output = value;
      else if (option === "--target" && targetName === undefined) targetName = value;
      else throw new Error(`invalid or duplicate option '${option} ${value}'\n${usage}`);
    }
    if (!emit || !output) throw new Error("'build' requires --emit llvm|obj and -o <output>\n" + usage);
    const normalized = (path: string): string => process.platform === "win32" ? resolve(path).toLowerCase() : resolve(path);
    if (normalized(filename) === normalized(output)) throw new Error("output path must differ from the input path");
  }
  const source = readFileSync(filename, "utf8");
  if (command === "check") {
    check(source, filename);
    process.stdout.write(`${filename}: OK\n`);
    return;
  }
  const target = resolveTarget(targetName);
  const ir = compile(source, filename, { target: target.name });
  // Stage next to the destination so a failed build leaves existing output intact.
  const outputPath = resolve(output!);
  const staging = mkdtempSync(join(dirname(outputPath), ".elyn-"));
  let scratch: string | undefined;
  try {
    const artifact = join(staging, basename(outputPath));
    if (emit === "llvm") writeFileSync(artifact, ir, "utf8");
    else {
      const assembler = resolveLLVMTool("llvm-as");
      const llc = resolveLLVMTool("llc");
      scratch = mkdtempSync(join(tmpdir(), "elyn-"));
      const llvmFile = join(scratch, "module.ll");
      const bitcodeFile = join(scratch, "module.bc");
      writeFileSync(llvmFile, ir, "utf8");
      runTool(assembler, [llvmFile, "-o", bitcodeFile]);
      runTool(llc, ["-filetype=obj", `-relocation-model=${target.relocation}`, ...target.llcArgs, bitcodeFile, "-o", artifact]);
    }
    renameSync(artifact, outputPath);
    process.stdout.write(`${output}: built ${emit}\n`);
  } finally {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
    rmSync(staging, { recursive: true, force: true });
  }
}

try {
  main(process.argv.slice(2));
} catch (error: unknown) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
