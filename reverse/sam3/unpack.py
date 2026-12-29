#!/usr/bin/env python3
"""PKLITE 로 압축된 DOS 실행 파일을 CPU 에뮬레이터에서 풀어 메모리 상태를 저장.

압축 해제 코드만 실행하며 디스크·네트워크 접근은 없다. 필요: pip install unicorn
사용법: python3 unpack.py MAIN.EXE main_unpacked.bin
"""
import struct
import sys

from unicorn import Uc, UC_ARCH_X86, UC_MODE_16, UC_HOOK_CODE, UC_HOOK_INTR
from unicorn import x86_const as x86

PSP, LOAD = 0x0FF0, 0x1000


def unpack(data):
    head = struct.unpack_from('<14H', data)
    uc = Uc(UC_ARCH_X86, UC_MODE_16)
    uc.mem_map(0, 0x110000)
    uc.mem_write(PSP * 16, b'\xcd\x20' + struct.pack('<H', 0x9FFF))
    uc.mem_write(LOAD * 16, data[head[4] * 16:])
    for i in range(head[3]):
        off, seg = struct.unpack_from('<2H', data, head[12] + 4 * i)
        at = (LOAD + seg) * 16 + off
        value = struct.unpack('<H', uc.mem_read(at, 2))[0] + LOAD
        uc.mem_write(at, struct.pack('<H', value & 0xFFFF))
    start = (head[11] + LOAD) & 0xFFFF
    for reg, value in ((x86.UC_X86_REG_DS, PSP), (x86.UC_X86_REG_ES, PSP), (x86.UC_X86_REG_CS, start),
                       (x86.UC_X86_REG_SS, (head[7] + LOAD) & 0xFFFF), (x86.UC_X86_REG_SP, head[8])):
        uc.reg_write(reg, value)
    state = {'moved': False, 'done': False}

    def on_code(u, address, size, _):
        cs = u.reg_read(x86.UC_X86_REG_CS)
        if cs != start and cs >= LOAD + head[7] - 0x800:
            state['moved'] = True            # 해제 코드가 위쪽 메모리로 옮겨 감
        elif state['moved'] and cs < LOAD + 0x2000:
            state['done'] = True             # 원래 프로그램으로 점프
            u.emu_stop()

    uc.hook_add(UC_HOOK_CODE, on_code)
    uc.hook_add(UC_HOOK_INTR, lambda u, n, _: u.emu_stop())
    uc.emu_start(start * 16 + head[10], 0x10FFFF, count=80_000_000)
    if not state['done']:
        raise RuntimeError('압축 해제 실패')
    return bytes(uc.mem_read(LOAD * 16, 0x60000))


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    with open(sys.argv[1], 'rb') as f:
        out = unpack(f.read())
    with open(sys.argv[2], 'wb') as f:
        f.write(out)
    print(f'{len(out)} bytes -> {sys.argv[2]}')
