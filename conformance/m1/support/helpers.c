#include <stdint.h>
static int32_t trace;
int32_t c_add_two(int32_t value) { return value + 2; }
int32_t c_identity(int32_t value) { return value; }
int32_t c_mark(int32_t value) { trace = trace * 10 + value; return value; }
int32_t c_state(void) { return trace; }
int32_t c_weighted(int32_t a, int32_t b, int32_t c, int32_t d, int32_t e, int32_t f, int32_t g, int32_t h) {
    return a + b * 2 + c * 3 + d * 4 + e * 5 + f * 6 + g * 7 + h * 8;
}
