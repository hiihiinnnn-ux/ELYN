/* Ring-0/QEMU-only hooks. Never link this implementation into a hosted test. */
typedef int i32;
typedef unsigned int u32;
typedef unsigned char u8;
_Static_assert(sizeof(i32) == 4, "ELYN ABI requires 32-bit int");

i32 arch_debug_byte(i32 value) {
    u8 byte = (u8)value;
    __asm__ volatile ("outb %0, %1" : : "a"(byte), "Nd"((unsigned short)0xe9));
    return (i32)byte;
}

i32 arch_debug_i32(i32 value) {
    u32 magnitude = (u32)value;
    u8 digits[10];
    unsigned count = 0;
    if (value < 0) {
        arch_debug_byte(45);
        magnitude = 0u - magnitude;
    }
    do {
        digits[count++] = (u8)(48u + magnitude % 10u);
        magnitude /= 10u;
    } while (magnitude != 0u);
    while (count != 0u) {
        arch_debug_byte((i32)digits[--count]);
    }
    arch_debug_byte(10);
    return value;
}

_Noreturn i32 arch_panic_halt(i32 code) {
    __asm__ volatile ("outl %0, %1" : : "a"((u32)code), "Nd"((unsigned short)0xf4));
    for (;;) {
        __asm__ volatile ("cli; hlt");
    }
}

/* The ELYN decoder reads exactly four bytes from this window. */
u8 *arch_low_bytes(i32 address) {
    if (address < 0x1000 || address > 0xa0000 - 4) arch_panic_halt(19);
    return (u8 *)(u32)address;
}

/* Zero-filled by the ELF loader in the reserved kernel region. */
u32 arch_frame_bitmap[3 + 2 * 32768];

u32 *arch_frame_state(void) {
    return arch_frame_bitmap;
}

/* Early boot has flat segments and paging disabled. */
u32 *arch_page_words(u32 address) {
    if (address < 0x200000 || (address & 4095u)) arch_panic_halt(19);
    return (u32 *)address;
}
