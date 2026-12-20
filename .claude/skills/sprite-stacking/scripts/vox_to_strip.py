#!/usr/bin/env python3
"""MagicaVoxel .vox -> 슬라이스 스트립 PNG (스프라이트 스태킹용). 표준 라이브러리만 씁니다.

사용법:
  python3 vox_to_strip.py model.vox out.png [--model 0] [--flip-y] [--scale 1]

출력: 슬라이스를 가로로 아래(z=0)부터 위로 이어 붙인 RGBA PNG.
      슬라이스 하나의 크기 = size_x x size_y (scale배).
      템플릿에서:  await VoxelModel.fromStrip('out.png', size_x, size_y)
      앞뒤가 뒤집혀 보이면 --flip-y 를 붙이세요.
"""
import argparse
import struct
import sys
import zlib


def iter_chunks(buf, pos, end):
    while pos + 12 <= end:
        cid = buf[pos:pos + 4].decode("ascii", "replace")
        n, m = struct.unpack_from("<ii", buf, pos + 4)
        yield cid, buf[pos + 12:pos + 12 + n]
        pos += 12 + n + m  # 자식 청크(m)는 건너뜀: SIZE/XYZI/RGBA는 MAIN 바로 아래에 있다


def parse_vox(path):
    buf = open(path, "rb").read()
    if buf[:4] != b"VOX ":
        sys.exit("VOX 파일이 아닙니다: " + path)
    if buf[8:12] != b"MAIN":
        sys.exit("MAIN 청크가 없습니다")
    n, m = struct.unpack_from("<ii", buf, 12)
    start = 20 + n
    models, palette, size = [], None, None
    for cid, content in iter_chunks(buf, start, start + m):
        if cid == "SIZE":
            size = struct.unpack_from("<iii", content, 0)
        elif cid == "XYZI":
            (count,) = struct.unpack_from("<i", content, 0)
            voxels = [struct.unpack_from("<BBBB", content, 4 + i * 4) for i in range(count)]
            models.append((size, voxels))
        elif cid == "RGBA":
            palette = [struct.unpack_from("<BBBB", content, i * 4) for i in range(256)]
    return models, palette


def fallback_palette():
    # RGBA 청크가 없는 오래된 파일용 근사 팔레트 (MagicaVoxel 기본 팔레트와 정확히 같지는 않음)
    pal = []
    for i in range(256):
        r, g, b = (i * 53) % 256, (i * 97) % 256, (i * 151) % 256
        pal.append((r, g, b, 255))
    return pal


def write_png(path, w, h, rgba):
    raw = b"".join(b"\x00" + bytes(rgba[y * w * 4:(y + 1) * w * 4]) for y in range(h))

    def chunk(tag, data):
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("vox")
    ap.add_argument("out")
    ap.add_argument("--model", type=int, default=0, help="파일에 모델이 여러 개일 때 번호 (기본 0)")
    ap.add_argument("--flip-y", action="store_true", help="y축 방향 뒤집기")
    ap.add_argument("--scale", type=int, default=1, help="픽셀 확대 배율 (가로세로만, 슬라이스 수는 그대로)")
    a = ap.parse_args()

    models, palette = parse_vox(a.vox)
    if not models:
        sys.exit("모델(XYZI)이 없습니다")
    if a.model >= len(models):
        sys.exit(f"모델 번호가 범위를 벗어남: 0~{len(models) - 1}")
    if palette is None:
        print("경고: RGBA 팔레트가 없어 근사 팔레트를 씁니다", file=sys.stderr)
        palette = fallback_palette()

    (sx, sy, sz), voxels = models[a.model]
    s = max(1, a.scale)
    W, H = sx * sz * s, sy * s
    rgba = bytearray(W * H * 4)
    colors = set()
    for x, y, z, ci in voxels:
        r, g, b, _ = palette[(ci - 1) % 256]
        colors.add((r, g, b))
        py = y if a.flip_y else (sy - 1 - y)
        for dy in range(s):
            for dx in range(s):
                i = (((py * s + dy) * W) + (z * sx + x) * s + dx) * 4
                rgba[i:i + 4] = bytes((r, g, b, 255))
    write_png(a.out, W, H, rgba)
    print(f"saved {a.out}  slices={sz}  slice={sx * s}x{sy * s}px  voxels={len(voxels)}  colors={len(colors)}")
    print(f"JS: SPRITES.myModel = bake(await VoxelModel.fromStrip('{a.out}', {sx * s}, {sy * s}));")


if __name__ == "__main__":
    main()
