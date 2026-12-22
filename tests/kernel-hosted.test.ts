import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { compile } from "../compiler/index.js";
import { resolveLLVMTool, runTool } from "../compiler/toolchain.js";
import { directory, root } from "./helpers.js";

for (const level of ["0", "2"]) {
  test(`kernel hosted model, memory map validation and physical page allocation at O${level}`, t => {
    const dir = directory(t);
    const ir = join(dir, "model.ll"), bc = join(dir, "model.bc"), obj = join(dir, "model.o");
    const source = readFileSync(join(root, "kernel-demo/kernel.elyn"), "utf8");
    writeFileSync(ir, compile(source, "kernel.elyn"));
    runTool(resolveLLVMTool("opt"), [`-passes=default<O${level}>`, ir, "-o", bc]);
    runTool(resolveLLVMTool("opt"), ["-passes=verify", "-disable-output", bc]);
    runTool(resolveLLVMTool("llc"), [`-O=${level}`, "-filetype=obj", "-relocation-model=pic", bc, "-o", obj]);
    const exe = join(dir, process.platform === "win32" ? "model.exe" : "model");
    runTool(resolveLLVMTool("clang"), ["-std=c11", "-Wall", "-Wextra", "-Werror", `-O${level}`,
      join(root, "kernel-demo/tests/host-model.c"), join(root, "kernel-demo/tests/maps.c"), obj, "-o", exe]);
    const result = spawnSync(exe, [], { encoding: "utf8", windowsHide: true, timeout: 10_000,
      env: { ...process.env, PATH: "", NODE_OPTIONS: "" } });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.replaceAll("\r\n", "\n"),
      "ELYN\n732803074\n16384\n42\n!13\n!12\n!13\nELYN\n732803074\n16384\nP=5\nA=2097152\n42\n");
  });
}
