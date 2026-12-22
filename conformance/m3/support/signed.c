#include <stdint.h>
int32_t *signed_words(void) { static int32_t words[] = {-2, 0}; return words; }
