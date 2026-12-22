/* ELYN K2, created by Ali Raed. Multiboot 1 entry. */
.set MB_MAGIC, 0x1badb002
.set MB_FLAGS, 0x00000003
.set MB_BOOT_MAGIC, 0x2badb002

.section .multiboot,"a",@progbits
.balign 4
.long MB_MAGIC
.long MB_FLAGS
.long -(MB_MAGIC + MB_FLAGS)

.section .text.boot,"ax",@progbits
.code32
.global _start
.type _start,@function
_start:
    cli
    cld
    movl %eax, %esi
    cmpl $MB_BOOT_MAGIC, %esi
    jne .Lbad_boot
    lgdt .Lgdt_pointer
    ljmp $0x08, $.Lflat
.Lflat:
    movw $0x10, %ax
    movw %ax, %ds
    movw %ax, %es
    movw %ax, %fs
    movw %ax, %gs
    movw %ax, %ss
    movl $__stack_top, %esp
    andl $-16, %esp
    xorl %ebp, %ebp
    /* cdecl: padding + two i32 arguments, 16-byte aligned before call. */
    subl $8, %esp
#ifdef KERNEL_PANIC_TEST
    pushl $0             /* Inject a missing boot record to test ELYN's guard. */
#else
    pushl %ebx           /* Loader's Multiboot information address. */
#endif
    pushl %esi           /* Original EAX, preserved across segment setup. */
    call elyn_kernel_boot
    addl $16, %esp
    movw $0xf4, %dx
    outl %eax, %dx
.Lhalt:
    cli
    hlt
    jmp .Lhalt
.Lbad_boot:
    movb $63, %al
    outb %al, $0xe9
    movl $1, %eax
    outl %eax, $0xf4
    jmp .Lhalt
.size _start, .-_start

.section .rodata.boot,"a",@progbits
.balign 8
.Lgdt:
    .quad 0x0000000000000000
    .quad 0x00cf9a000000ffff
    .quad 0x00cf92000000ffff
.Lgdt_end:
.Lgdt_pointer:
    .word .Lgdt_end - .Lgdt - 1
    .long .Lgdt

.section .bss.stack,"aw",@nobits
.balign 16
.global __stack_bottom
.global __stack_top
__stack_bottom:
    .skip 16384
__stack_top:

.section .note.GNU-stack,"",@progbits
