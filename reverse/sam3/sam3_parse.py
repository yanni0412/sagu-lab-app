#!/usr/bin/env python3
"""삼국지III(DOS 한글판) 시나리오 파일 해석기. 읽기 전용.

사용법: python3 sam3_parse.py <게임 폴더> [시나리오 1-6] [장수 이름]
"""
import struct
import sys
from pathlib import Path

OFF_HDR, OFF_SIZE = 6, 55                 # SNDATA?B.CIM 장수 레코드
STATS = ['육지', '수지', '무력', '지력', '정치', '매력']   # 레코드 +11 .. +16
ITEMS = (0x2B, 20, 13)                    # SNDATA?.CIM: (첫 이름 위치, 간격, 개수)
CITIES = (0x163, 67, 46)
PLACES = (0xD3A, 25, 22)


def text(raw):
    return raw.split(b'\0')[0].decode('euc-kr', 'replace')


def is_name(raw):
    return len(raw) >= 2 and 0xB0 <= raw[0] <= 0xC8 and 0xA1 <= raw[1] <= 0xFE


def officers(data):
    for base in range(OFF_HDR, len(data) - OFF_SIZE + 1, OFF_SIZE):
        rec = data[base:base + OFF_SIZE]
        if not is_name(rec[43:45]):
            return                        # 장수 표의 끝
        yield {'이름': text(rec[43:51]), '병사(추정)': struct.unpack_from('<H', rec)[0],
               **dict(zip(STATS, rec[11:17])), '상성': rec[17], '의리': rec[18], '충성': rec[19],
               '위치': f'0x{base:04x}', '원본': rec.hex(' ')}


def table(data, first, step, count):
    return [text(data[first + i * step:first + i * step + 14]) for i in range(count)]


def main(argv):
    if len(argv) < 2:
        sys.exit(__doc__)
    folder, no = Path(argv[1]), int(argv[2]) if len(argv) > 2 else 1
    head = (folder / f'SNDATA{no}.CIM').read_bytes()
    people = list(officers((folder / f'SNDATA{no}B.CIM').read_bytes()))
    if len(argv) > 3:
        for p in (p for p in people if p['이름'] == argv[3]):
            print('\n'.join(f'{k}: {v}' for k, v in p.items()))
        return
    year = struct.unpack_from('<H', head, 2)[0] + 1
    print(f'시나리오 {no}: {year}년, 장수 {len(people)}명')
    for label, spec in (('보물', ITEMS), ('도시', CITIES), ('지명', PLACES)):
        names = table(head, *spec)
        print(f'{label} {len(names)}개: {", ".join(names[:3])} …')


if __name__ == '__main__':
    main(sys.argv)
