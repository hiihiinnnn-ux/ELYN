export interface KernelImageInfo {
  readonly format: "ELF32-i386";
  readonly entry: number;
  readonly multibootOffset: number;
  readonly stackBytes: number;
  readonly loadSegments: readonly { address: number; memoryBytes: number; flags: number }[];
}

export function verifyKernelImage(bytes: Buffer, definedSymbols: string, undefinedSymbols: string): KernelImageInfo {
  function require(condition: boolean, message: string): void {
    if (!condition) throw new Error(`invalid kernel image: ${message}`);
  }
  require(bytes.length >= 52, "truncated ELF header");
  require(bytes.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46])), "missing ELF magic");
  require(bytes[4] === 1 && bytes[5] === 1 && bytes[6] === 1, "expected ELF32 little endian");
  require(bytes.readUInt16LE(16) === 2 && bytes.readUInt16LE(18) === 3, "expected static i386 executable");
  require(bytes.readUInt32LE(20) === 1 && bytes.readUInt16LE(40) === 52, "invalid ELF version/header size");
  require(undefinedSymbols.trim() === "", `unresolved symbols: ${undefinedSymbols.trim()}`);
  const entry = bytes.readUInt32LE(24);
  const phoff = bytes.readUInt32LE(28);
  const phsize = bytes.readUInt16LE(42);
  const phcount = bytes.readUInt16LE(44);
  require(phsize === 32 && phcount >= 2 && phoff >= 52 && phoff + phsize * phcount <= bytes.length,
    "invalid program header table");
  const loads: { address: number; memoryBytes: number; flags: number; offset: number; fileBytes: number }[] = [];
  let stackHeader = false;
  for (let index = 0; index < phcount; index++) {
    const offset = phoff + index * phsize;
    const type = bytes.readUInt32LE(offset);
    const flags = bytes.readUInt32LE(offset + 24);
    require(type !== 2 && type !== 3 && type !== 7, "dynamic loader, dynamic linking and TLS are unsupported");
    if (type === 0x6474e551) {
      require((flags & 1) === 0, "executable stack");
      stackHeader = true;
    }
    if (type !== 1) continue;
    const fileOffset = bytes.readUInt32LE(offset + 4);
    const address = bytes.readUInt32LE(offset + 8);
    const physical = bytes.readUInt32LE(offset + 12);
    const fileBytes = bytes.readUInt32LE(offset + 16);
    const memoryBytes = bytes.readUInt32LE(offset + 20);
    require((flags & 3) !== 3, "writable executable load segment");
    require(address === physical && address >= 0x100000 && address + memoryBytes <= 0x200000,
      "load address outside the reserved 1 to 2 MiB kernel region");
    require(fileBytes <= memoryBytes && fileOffset + fileBytes <= bytes.length, "truncated load segment");
    loads.push({ address, memoryBytes, flags, offset: fileOffset, fileBytes });
  }
  require(loads.length >= 2 && Math.min(...loads.map(load => load.address)) === 0x100000, "missing 1 MiB load base");
  require(stackHeader, "missing non-executable stack header");
  require(loads.some(load => (load.flags & 1) !== 0 && entry >= load.address && entry < load.address + load.memoryBytes),
    "entry is not inside executable memory");
  const symbols = new Map<string, number>();
  for (const line of definedSymbols.split(/\r?\n/)) {
    const match = /^([0-9a-fA-F]+)\s+\w\s+(\S+)\s*$/.exec(line.trim());
    if (match) symbols.set(match[2]!, Number.parseInt(match[1]!, 16));
  }
  require(symbols.get("_start") === entry, "entry does not match _start");
  for (const symbol of ["elyn_kernel_boot", "elyn_kernel_pages", "elyn_kernel_entry", "elyn_kernel_panic",
    "elyn_kernel_page_bytes", "elyn_main", "elyn_page_init", "elyn_page_alloc", "elyn_page_alloc_zeroed",
    "elyn_page_free", "elyn_page_free_count"]) {
    require(symbols.has(symbol), `missing ELYN symbol ${symbol}`);
  }
  const bottom = symbols.get("__stack_bottom");
  const top = symbols.get("__stack_top");
  require(bottom !== undefined && top !== undefined && top - bottom === 16384 && top % 16 === 0,
    "expected aligned 16 KiB stack");
  require(loads.some(load => (load.flags & 2) !== 0 && bottom! >= load.address && top! <= load.address + load.memoryBytes),
    "stack is not inside writable memory");
  const state = symbols.get("arch_frame_bitmap");
  const stateSize = (3 + 2 * 32768) * 4;
  require(state !== undefined && state % 4 === 0 && (state + stateSize <= bottom! || state >= top!) &&
    loads.some(load => (load.flags & 2) !== 0 && state >= load.address + load.fileBytes &&
      state + stateSize <= load.address + load.memoryBytes), "allocator state must be in writable zero-filled memory outside the stack");
  let multibootOffset = -1;
  for (let offset = 0; offset + 12 <= Math.min(8192, bytes.length); offset += 4) {
    if (bytes.readUInt32LE(offset) !== 0x1badb002) continue;
    require(multibootOffset === -1, "ambiguous Multiboot headers");
    require(bytes.readUInt32LE(offset + 4) === 3, "unexpected Multiboot flags");
    require(((bytes.readUInt32LE(offset) + bytes.readUInt32LE(offset + 4) + bytes.readUInt32LE(offset + 8)) >>> 0) === 0,
      "Multiboot checksum mismatch");
    require(loads.some(load => offset >= load.offset && offset + 12 <= load.offset + load.fileBytes), "Multiboot header is not loaded");
    multibootOffset = offset;
  }
  require(multibootOffset >= 0, "Multiboot header missing from first 8 KiB");
  return { format: "ELF32-i386", entry, multibootOffset, stackBytes: top! - bottom!,
    loadSegments: loads.map(({ address, memoryBytes, flags }) => ({ address, memoryBytes, flags })) };
}
