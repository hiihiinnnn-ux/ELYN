# K1 memory discovery on i686

This is the historical K1 contract. [K2](page-allocator.md) retains the
map checks, moves byte decoding into ELYN and adds physical page ownership.

ELYN is an experimental language created by Ali Raed. The [kernel](../kernel-demo/kernel.elyn)
uses [M2 control flow and bit operations](language.md) to read the guest's
Multiboot 1 map at boot. The same kernel image runs at multiple RAM sizes.
It reports a count of complete 4 KiB pages, without allocating or writing them.

## Boot contract

[Startup](../kernel-demo/arch/i686/boot.S) retains K0's flat segments, disabled
interrupts and aligned 16 KiB stack. It checks EAX for `0x2badb002`, preserves
EBX, and calls `elyn_kernel_boot(magic, info)` through the i686 C ABI. The
second argument is the actual information address. The panic image passes
zero there to test the ELYN guard. Hosted callers can still use the K0
`elyn_main()` and `elyn_kernel_entry(magic)` paths without reading a map.

The [Multiboot information format](https://android.googlesource.com/platform/external/grub/+/1650e5296608be8925d9831310c9ad3595fd6869/docs/multiboot.info)
defines the flags and record layout. K1 supports the low-memory placement of
[QEMU's PC loader](https://github.com/qemu/qemu/blob/v8.2.2/hw/i386/multiboot.c).
Its [C hook](../kernel-demo/arch/i686/debug.c) reads four volatile bytes in
little-endian order. Both the hook and the ELYN parser enforce a conventional
memory window from `0x1000` inclusive to `0xa0000` exclusive. This assumes
the loader has supplied readable, stable memory in the emulated machine.
No general pointer type or memory protection is implied.

1. Validate the first 52 information bytes before reading flags. Require bit
   6 for the map. If bit 3 is set, reject any nonzero module count at offset 20.
2. Read map length and address at offsets 44 and 48. Accept 24 to 65,536 bytes
   wholly within the window and disjoint from the 52-byte prefix. Check by
   subtraction before forming the end address.
3. Each record begins with a four-byte payload size. Require at least 20 bytes
   after it and enough bytes remaining for the entire payload. Read base,
   length and type, then skip extension bytes. A truncated tail invalidates
   the whole map.
4. Compare unsigned words by flipping the sign bit before an i32 comparison.
   Add the two 64-bit fields as low and high halves with an explicit carry.
   Reject wraparound, empty ranges, descending order and overlaps, including
   reserved and high-memory records. This deliberately rejects some firmware
   maps that a more general loader could normalize.
5. Intersect each type-1 range with `[2 MiB, 4 GiB)`. Round its start up and
   exclusive end down to page boundaries. Gaps, partial pages and other types
   contribute zero. Adjacent entries are counted separately. The link script
   and ELF checks keep the entire kernel and stack below 2 MiB. At most
   1,048,064 pages fit this window, so the final count fits i32.

`elyn_kernel_pages(info)` returns a positive count or a negative error code.
Only a complete successful scan prints `P=<pages>`. The boot function sends
errors to the ELYN panic handler. A guard in Assembly rejects a bad initial
EAX even earlier with `?`. The C hook has a final independent halt guard.

| Code | Meaning |
| --- | --- |
| 12 | Invalid magic passed directly to the ELYN boot function |
| 13 | Information address absent or outside the supported window |
| 14 | Map flag absent |
| 15 | Unsupported modules or invalid map range |
| 16 | Invalid record size or truncated data |
| 17 | Empty, wrapping, overlapping or unordered physical interval |
| 18 | No complete eligible pages |
| 19 | C word-read guard halted before an out-of-window access |

## Reproduce

Use the [pinned tools](toolchain.md). Run these commands from the repository
root on Ubuntu 24.04 x64 with `qemu-system-x86` installed. The verification
and M2 commands run hosted tests. The last builds and boots the kernel.

```sh
npm ci --ignore-scripts
bash scripts/setup-llvm.sh
export ELYN_LLVM_BIN="$PWD/.tools/llvm-21.1.8-linux-x64/bin"
npm run verify
npm run test:m2
npm run kernel:smoke
```

For a Windows cross-build after [setup](toolchain.md), use
`npm.cmd run kernel:build`. Run `node scripts/test-kernel-qemu.mjs` to test
existing images where QEMU is available. The [kernel guide](../kernel-demo/README.md)
covers individual object commands, the QEMU override and artifacts.

## Measured results

[Acceptance for a92fbd3](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50813866202)
passed 170 Node tests per host on
[Windows x64](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50813866202/job/156818675436)
and [Linux x64](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50813866202/job/156818674959).
Each ran the 42 M1 cases, all four M1 examples and the 22 M2 cases at O0/O2
for valid programs. The unchanged 38-case M0 suite also passed on Linux.
The [Windows package tests](https://github.com/hiihiinnnn-ux/ELYN/actions/runs/50813866189)
passed. Publication is disabled on pull requests.

[Hosted fixtures](../kernel-demo/tests/maps.c) cover malformed records,
extensions, flags, gaps, reserved memory and high addresses. They compare
63 boundary combinations to a separate 64-bit C calculation and fail unexpected
reads. The [independent M2 cases](../conformance/m2/manifest.json) include
a million-iteration loop and a C side-effect trace for short-circuit calls.

The Linux job ran eight i686 guests with QEMU 8.2.2 under TCG. It checked the
full debug output and process status. The expected normal counts are fixtures
for this PC firmware layout, which reserves another 128 KiB at the top of RAM.
The guest derives its counts solely from the supplied map.

| Guest | O0 and O2 output | Status per boot |
| --- | --- | --- |
| 32 MiB | `P=7648` then `42` | 85 |
| 64 MiB | `P=15840` then `42` | 85 |
| 128 MiB | `P=32224` then `42` | 85 |
| Missing information, 32 MiB | `!13` | 27 |

The normal output starts with `ELYN`, `732803074` and `16384` on separate
lines. The QEMU report under `build/kernel-demo/` records the command, version,
output and status for each boot. A static build alone records no boot.

Local Windows verification passed 119 unit tests, three image tests and
22 M2 cases in codegen mode. The hosted model passed at O2. Windows Code
Integrity blocked the local O0 executable and QEMU was unavailable locally.
The successful hosted runs above supply execution evidence for both levels.

K1 provides a memory inventory for this 32-bit guest. Frame ownership,
allocation, paging, interrupt handling, other bootloaders and physical
hardware testing remain separate work.
