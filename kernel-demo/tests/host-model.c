/* Hosted test model only: prints via libc; does not execute privileged I/O. */
#include <stdint.h>
#include <stdio.h>
#include <inttypes.h>
int32_t arch_debug_byte(int32_t value) { unsigned char byte = (unsigned char)value; putchar(byte); return byte; }
int32_t arch_debug_i32(int32_t value) { printf("%" PRId32 "\n", value); return value; }
int32_t arch_panic_halt(int32_t code) { return code; }
extern int32_t elyn_main(void);
extern void test_maps(void);
extern int32_t elyn_kernel_boot(int32_t magic, int32_t info);
extern int32_t elyn_kernel_panic(int32_t code);
int main(void) {
    if (elyn_main() != 42) return 1;
    if (elyn_kernel_panic(13) != 13) return 2;
    test_maps();
    if (elyn_kernel_boot(0, 0) != 12) return 3;
    if (elyn_kernel_boot(0x2badb002, 0) != 13) return 4;
    if (elyn_kernel_boot(0x2badb002, 0x9500) != 42) return 5;
    return 0;
}
