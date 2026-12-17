# 시험용 가짜 카메라 영상: 처음 10초는 가만히, 그다음 4초는 상자가 움직임 (반복 재생됨)
import sys
W, H, FPS = 320, 240, 15
out = open(sys.argv[1], 'wb')
out.write(f"YUV4MPEG2 W{W} H{H} F{FPS}:1 Ip A1:1 C420jpeg\n".encode())
uv = bytes([128]) * ((W // 2) * (H // 2))
for f in range(FPS * 14):
    y = bytearray([60]) * (W * H)
    # 고정된 배경 무늬
    for r in range(0, H, 40):
        for c in range(W):
            y[r * W + c] = 90
    if f >= FPS * 10:
        x0 = 20 + ((f - FPS * 10) * 9) % (W - 100)
        for r in range(80, 180):
            row = r * W
            y[row + x0: row + x0 + 70] = bytes([230]) * 70
    out.write(b"FRAME\n" + bytes(y) + uv + uv)
out.close()
