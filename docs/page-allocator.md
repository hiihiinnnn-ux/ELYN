# K2 physical page allocator

ELYN is experimental, created by Ali Raed. [K2](../kernel-demo/kernel.elyn)
runs on one i686 CPU with interrupts and paging disabled. It owns 4 KiB
physical frames in the QEMU PC guest. It provides no virtual mappings,
heap, memory protection, locks or general hardware compatibility.

## Where pages come from

The [startup code](../kernel-demo/arch/i686/boot.S) passes the Multiboot 1
magic and information address to `elyn_kernel_boot`. K2 keeps the
[K1 validation rules](kernel-memory.md). It assumes a trusted, stable loader
map, flat addressing and all retained boot data below 2 MiB. Boot modules
are rejected. The information prefix and map must be disjoint and fit
inside [0x1000, 0xa0000). The map is capped at 64 KiB. The C hook checks
a four-byte window and returns a byte pointer. ELYN reads the potentially
unaligned little-endian fields using [typed indexing](language.md).

Every record must fit, contain at least 20 payload bytes and describe a
nonempty, sorted, non-overlapping interval. A wrapping u64 end fails.
Only type 1 intervals contribute pages. Round each start up and each end
down to a page boundary, then intersect with [2 MiB, 4 GiB). A page crossing
a record boundary is excluded. The largest possible pool has 1,048,064 pages.
The ELF verifier and linker keep code, stack and metadata below 2 MiB.

## C ABI and ownership

| C function | Result |
| --- | --- |
| `int32_t elyn_kernel_pages(int32_t info)` | Read-only inventory, independent of current allocations |
| `int32_t elyn_page_init(int32_t info)` | Initial count, negative error on failure |
| `uint32_t elyn_page_free_count(void)` | Remaining free frames, zero before initialization |
| `uint32_t elyn_page_alloc(void)` | Lowest free physical byte address, contents unspecified |
| `uint32_t elyn_page_alloc_zeroed(void)` | Same allocation with all 4096 bytes cleared before return |
| `int32_t elyn_page_free(uint32_t address)` | 1 when released, 0 on invalid input |

Both allocations return zero when uninitialized or exhausted. An allocated
address belongs to the caller until released. A caller must stop using all
aliases at release. A raw allocation can expose old contents. Use zeroed
allocation when handing storage to a new owner. A free requires a currently
allocated, aligned and eligible frame. This catches immediate double frees.
The allocator cannot identify a stale address after reallocation or determine
which caller owns a live frame. It offers no concurrency guarantees.

The [C shim](../kernel-demo/arch/i686/debug.c) provides 65,539 zero-filled
u32 words (262,156 bytes) in the kernel's reserved region. The first three
hold a ready flag, a free count and the lowest candidate bitmap word.
Two 32,768-word bitmaps start at offsets 3 and 32,771. Each bit represents
a physical frame number. Eligibility stays fixed after initialization.
Allocation clears the lowest available free bit and decrements the count.
Freeing restores that bit, increments the count and rewinds the search
cursor when necessary. Free takes constant time. A worst-case allocation
scans the bitmap. Clearing a page writes 1,024 words through a pointer
supplied by the architecture hook.

Initialization publishes readiness only after the full scan succeeds.
Failure leaves allocation disabled, and a retry clears both maps first.
Reinitialization of a live pool fails without changing its contents.
Boot panics with the positive magnitude of a failure code.

| Code | Reason |
| --- | --- |
| 12 | Invalid boot magic in the ELYN entry |
| 13–18 | Invalid information pointer, missing map, invalid layout/modules, malformed record, invalid interval or no eligible pages, respectively |
| 19 | Architecture hook address guard failed |
| 20 | Reinitialization of a live allocator |
| 21 | The boot allocation probe failed |

## Verification

Use the [pinned setup](toolchain.md) and run from the repository root.
On Windows substitute `npm.cmd` for `npm`.

```sh
npm run test:unit
npm run test:m3
node --test dist/tests/kernel-hosted.test.js dist/tests/kernel-native.test.js
npm run kernel:build
node scripts/test-kernel-qemu.mjs
```

The M3 runner checks 15 invalid programs and nine native programs at O0 and
O2. Each valid case must assemble, pass LLVM verification, match the expected
imports/exports, link and print the exact expected result. To verify and link
without executing the native binaries, use this command after `npm run build`.

```sh
python conformance/m1/run.py --compiler node dist/cli/main.js --manifest conformance/m3/manifest.json --mode codegen --report build/m3-codegen.json
```

[Hosted C fixtures](../kernel-demo/tests/maps.c) use synthetic pages. They
exercise malformed input followed by retry, sparse regions, the first and
last bits of bitmap words, crossing 2 GiB, the final frame at 0xfffff000,
exhaustion, invalid frees, reuse and full-page zeroing with guard words.
The hosted model cannot demonstrate physical writes inside a booted guest.

The [QEMU test](../scripts/test-kernel-qemu.mjs) boots both optimization
levels with 32, 64 and 128 MiB. The guest writes distinct values to the
first and last words of two frames, checks isolation, rejects misaligned
and repeated frees, reallocates the lowest frame, checks all 1,024 words
for zero and restores the original free count. Only then does it print
`A=2097152` and finish with
`42`. The page counts are 7648, 15840 and 32224. Two additional panic boots
must print `!13`. See the [kernel guide](../kernel-demo/README.md) for full
output, QEMU setup and exit statuses. The build and boot reports under
`build/kernel-demo/` are separate.
