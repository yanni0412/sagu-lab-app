package com.honeyappa.photoframe;

/**
 * 아주 작은 그림을 흐리게 만드는 "상자 흐림(box blur)".
 * 같은 흐림을 3번 겹치면 가우시안 흐림과 거의 같아집니다.
 * 픽셀 배열(int ARGB)만 다루므로 안드로이드 없이 테스트할 수 있습니다.
 */
final class Blur {

    private Blur() {
    }

    static void boxBlur(int[] px, int w, int h, int radius, int passes) {
        if (w <= 0 || h <= 0 || radius <= 0 || px.length < w * h) return;
        int[] tmp = new int[w * h];
        for (int p = 0; p < passes; p++) {
            blurLines(px, tmp, w, h, radius, true);   // 가로 방향: px → tmp
            blurLines(tmp, px, w, h, radius, false);  // 세로 방향: tmp → px
        }
    }

    /**
     * 한 방향으로 흐립니다. 가장자리는 끝 픽셀을 반복한 것으로 봅니다.
     */
    private static void blurLines(int[] src, int[] dst, int w, int h, int r, boolean horizontal) {
        int lines = horizontal ? h : w;
        int len = horizontal ? w : h;
        int window = r * 2 + 1;
        for (int line = 0; line < lines; line++) {
            int sa = 0, sr = 0, sg = 0, sb = 0;
            for (int i = -r; i <= r; i++) {
                int c = src[index(line, clamp(i, len), w, horizontal)];
                sa += c >>> 24;
                sr += (c >> 16) & 0xFF;
                sg += (c >> 8) & 0xFF;
                sb += c & 0xFF;
            }
            for (int i = 0; i < len; i++) {
                dst[index(line, i, w, horizontal)] =
                        ((sa / window) << 24) | ((sr / window) << 16) | ((sg / window) << 8) | (sb / window);
                int out = src[index(line, clamp(i - r, len), w, horizontal)];
                int in = src[index(line, clamp(i + r + 1, len), w, horizontal)];
                sa += (in >>> 24) - (out >>> 24);
                sr += ((in >> 16) & 0xFF) - ((out >> 16) & 0xFF);
                sg += ((in >> 8) & 0xFF) - ((out >> 8) & 0xFF);
                sb += (in & 0xFF) - (out & 0xFF);
            }
        }
    }

    private static int index(int line, int i, int w, boolean horizontal) {
        return horizontal ? line * w + i : i * w + line;
    }

    private static int clamp(int i, int len) {
        return i < 0 ? 0 : (i >= len ? len - 1 : i);
    }
}
