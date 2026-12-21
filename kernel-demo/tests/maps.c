/* Synthetic byte-addressed Multiboot 1 fixtures. No physical memory access. */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

extern int32_t elyn_kernel_pages(int32_t info);

enum { INFO = 0x9500, MAP = 0x9000 };
static uint8_t info[52], records[512];
static unsigned used;

static void put(uint8_t *p, uint32_t word) {
    for (unsigned i = 0; i < 4; i++) p[i] = (uint8_t)(word >> (8 * i));
}

static uint32_t get(const uint8_t *p) {
    return p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

int32_t arch_low_word(int32_t address) {
    if (address == INFO ||
        ((get(info) & 64) && (address == INFO + 44 || address == INFO + 48)) ||
        ((get(info) & 8) && address == INFO + 20)) {
        return (int32_t)get(info + (address - INFO));
    }
    if (address >= MAP && used >= 4 && (unsigned)(address - MAP) <= used - 4 &&
        get(info + 44) >= 4 && (unsigned)(address - MAP) <= get(info + 44) - 4) {
        return (int32_t)get(records + (address - MAP));
    }
    fprintf(stderr, "unexpected boot read at %d\n", (int)address);
    abort();
}

static void reset(void) {
    memset(info, 0, sizeof info);
    memset(records, 0, sizeof records);
    used = 0;
    put(info, 64);
    put(info + 48, MAP);
}

static void add(uint64_t base, uint64_t length, uint32_t type, unsigned extra) {
    if (extra > sizeof records - used || sizeof records - used - extra < 24) abort();
    uint8_t *p = records + used;
    put(p, 20 + extra);
    put(p + 4, (uint32_t)base);
    put(p + 8, (uint32_t)(base >> 32));
    put(p + 12, (uint32_t)length);
    put(p + 16, (uint32_t)(length >> 32));
    put(p + 20, type);
    used += 24 + extra;
    put(info + 44, used);
}

static void expect(int line, int32_t address, int32_t expected) {
    int32_t result = elyn_kernel_pages(address);
    if (result != expected) {
        fprintf(stderr, "memory map fixture at line %d: expected %d, got %d\n", line, (int)expected, (int)result);
        exit(1);
    }
}
#define CHECK(result) expect(__LINE__, INFO, result)

void test_maps(void) {
    reset();
    expect(__LINE__, 0, -13);
    expect(__LINE__, -1, -13);
    expect(__LINE__, 0xa0000 - 51, -13);
    put(info, 1);
    CHECK(-14);
    put(info, 64 | 8);
    put(info + 20, 1);
    CHECK(-15);
    reset();
    CHECK(-15);
    add(0x200000, 4096, 1, 0);
    put(info + 48, 0);
    CHECK(-15);
    put(info + 48, 0xa0000 - 23);
    CHECK(-15);
    put(info + 48, INFO - 8);
    CHECK(-15);
    put(info + 48, MAP);
    put(info + 44, 65537);
    CHECK(-15);
    put(info + 44, UINT32_MAX);
    CHECK(-15);
    put(info + 44, 23);
    CHECK(-15);
    put(info + 44, 24);
    put(records, 19);
    CHECK(-16);
    put(records, 21);
    CHECK(-16);
    put(records, UINT32_MAX);
    CHECK(-16);
    put(records, 20);
    put(info + 44, 25);
    CHECK(-16); /* No partial success or read of a truncated successor. */
    reset();
    add(0, 0, 1, 0);
    CHECK(-17);
    reset();
    add(0x200000, 8192, 1, 0);
    add(0x201000, 4096, 2, 0);
    CHECK(-17);
    reset();
    add(0x100000000ULL, 4096, 2, 0);
    add(0x300000, 4096, 1, 0);
    CHECK(-17);
    reset();
    add(UINT64_MAX - 1, 2, 1, 0);
    CHECK(-17);
    reset();
    add(0x100000000ULL, UINT64_MAX, 1, 0);
    CHECK(-17);
    reset();
    add(0, 0x200000, 1, 0);
    add(0x200000, 4096, 2, 0);
    add(0x201001, 4095, 1, 0);
    add(0x100000000ULL, 0x100000000ULL, 1, 0);
    CHECK(-18);
    reset();
    add(0x200000, 0x100000000ULL, 1, 0);
    CHECK(1048064);
    reset();
    add(0xffffe001, 0x8000, 1, 0);
    CHECK(1);

    /* Independent 64-bit rounding oracle across sign, page and address boundaries. */
    const uint64_t bases[] = {0, 0x1fffff, 0x200000, 0x200001, 0x7fffffff, 0x80000000,
                              0xffffe000, 0xfffff001, 0x100000000ULL};
    const uint64_t lengths[] = {1, 4095, 4096, 8191, 8192, 0x80000001, 0x100000001ULL};
    for (unsigned i = 0; i < sizeof bases / sizeof bases[0]; i++) {
        for (unsigned j = 0; j < sizeof lengths / sizeof lengths[0]; j++) {
            reset();
            add(bases[i], lengths[j], 1, i);
            uint64_t first = (bases[i] + 4095) / 4096;
            uint64_t limit = (bases[i] + lengths[j]) / 4096;
            if (first < 512) first = 512;
            if (limit > 1048576) limit = 1048576;
            CHECK(limit > first ? (int32_t)(limit - first) : -18);
        }
    }

    /* Leave this map for the hosted boot test. Two disjoint usable regions,
       an odd-sized extension, reserved bytes, and memory above 4 GiB. */
    reset();
    add(0, 0x203000, 1, 3);
    add(0x203000, 4096, 2, 0);
    add(0x204001, 12287, 1, 0);
    add(0x100000000ULL, 8192, 1, 0);
    CHECK(5);
}
