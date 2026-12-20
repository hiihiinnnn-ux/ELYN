#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
extern int32_t elyn_add(int32_t left, int32_t right);
int main(void) {
    printf("%" PRId32 "\n", elyn_add(20, 22));
    return 0;
}
