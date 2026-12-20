#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>

extern int32_t elyn_main(void);

int main(void) {
    printf("%" PRId32 "\n", elyn_main());
    return 0;
}
