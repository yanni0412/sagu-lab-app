package com.honeyappa.photoframe;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class BlurTest {

    @Test
    public void flatColorStaysTheSame() {
        int w = 20, h = 10;
        int[] px = new int[w * h];
        java.util.Arrays.fill(px, 0xFF336699);
        Blur.boxBlur(px, w, h, 4, 3);
        for (int c : px) assertEquals(0xFF336699, c);
    }

    @Test
    public void hardEdgeBecomesSoft() {
        int w = 40, h = 4;
        int[] px = new int[w * h];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                px[y * w + x] = x < w / 2 ? 0xFF000000 : 0xFFFFFFFF;
        Blur.boxBlur(px, w, h, 3, 3);
        int mid = px[w / 2] & 0xFF;
        assertTrue("edge should be grey after blur: " + mid, mid > 40 && mid < 215);
        assertEquals(0xFF, px[0] >>> 24); // 불투명도 유지
        assertEquals(0x00, px[0] & 0xFF); // 먼 곳은 그대로 검정
        assertEquals(0xFF, px[w - 1] & 0xFF); // 먼 곳은 그대로 흰색
    }

    @Test
    public void tinyImagesDoNotCrash() {
        int[] one = {0xFF123456};
        Blur.boxBlur(one, 1, 1, 4, 3);
        assertEquals(0xFF123456, one[0]);
        Blur.boxBlur(new int[0], 0, 0, 4, 3);
    }
}
