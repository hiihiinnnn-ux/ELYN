#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
extern int32_t elyn_get_answer(void);
int main(void) { printf("%" PRId32 "\n", elyn_get_answer()); return 0; }
