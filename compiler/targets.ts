export type TargetName = "host" | "i686-none-elf";

export interface TargetConfig {
  readonly name: TargetName;
  readonly triple?: string;
  readonly dataLayout?: string;
  readonly attributes: string;
  readonly relocation: "pic" | "static";
  readonly llcArgs: readonly string[];
}

const targets: Readonly<Record<TargetName, TargetConfig>> = {
  host: { name: "host", attributes: "", relocation: "pic", llcArgs: [] },
  "i686-none-elf": {
    name: "i686-none-elf",
    triple: "i686-unknown-none-elf",
    // Probed from pinned Clang 21.1.8 for this exact triple.
    dataLayout: "e-m:e-p:32:32-p270:32:32-p271:32:32-p272:64:64-i128:128-f64:32:64-f80:32-n8:16:32-S128",
    attributes: ' nounwind "no-builtins" "target-features"="-mmx,-sse,-sse2,-x87"',
    relocation: "static",
    llcArgs: ["-mtriple=i686-unknown-none-elf", "-mattr=-mmx,-sse,-sse2,-x87"],
  },
};

export function resolveTarget(name: string = "host"): TargetConfig {
  if (name !== "host" && name !== "i686-none-elf") {
    throw new Error(`unsupported target '${name}'; supported targets: host, i686-none-elf`);
  }
  return targets[name];
}
