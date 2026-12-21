#include <stdint.h>
static uint32_t digits;
int32_t mark(int32_t n) {
    digits = digits * 10u + (uint32_t)n;
    return n;
}
int32_t trace(void) { return (int32_t)digits; }
