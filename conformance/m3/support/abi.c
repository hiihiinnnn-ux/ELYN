#include <stdint.h>
#include <stdio.h>

extern int32_t elyn_main(void);
extern uint8_t elyn_change(uint8_t *, uint16_t *, uint32_t *, uint16_t);
static uint64_t d[] = {11, 9007199254740993ULL, 33};
uint64_t *wide(void) { return d; }
uint8_t narrow(uint16_t n) { return n == 0xfedc ? 0xfe : 0; }

int main(void) {
    uint8_t b[] = {11, 0, 33};
    uint16_t h[] = {11, UINT16_MAX, 33};
    uint32_t w[] = {11, UINT32_MAX, 33};
    if (elyn_change(b, h, w, 0xfedc) != 0xfe) return 1;
    if (b[0] != 11 || b[1] != 0xfe || b[2] != 33) return 2;
    if (h[0] != 11 || h[1] != 0 || h[2] != 33) return 3;
    if (w[0] != 11 || w[1] != 0x7fffffff || w[2] != 33) return 4;
    if (d[0] != 11 || d[1] != 9007199254741034ULL || d[2] != 33) return 5;
    if (elyn_main() != 42) return 6;
    puts("42");
    return 0;
}
