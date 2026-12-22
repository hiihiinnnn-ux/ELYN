#include <stdint.h>
uint32_t next(void) { static uint32_t count; return count++; }
uint32_t *buffer(void) { static uint32_t data[4]; return data; }
