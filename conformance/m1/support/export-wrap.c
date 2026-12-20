#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
extern int32_t elyn_add(int32_t a, int32_t b);
int main(void) { printf("%" PRId32 "\n", elyn_add(INT32_MAX, 1)); return 0; }
