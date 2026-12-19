package com.honeyappa.photoframe;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class BitmapMathTest {

    private static final int W = 1280, H = 800; // SM-T536 화면

    @Test
    public void bigCameraPhotoIsSampledDownButStaysSharp() {
        // 4000x3000 사진을 "전체 보기"로: 필요한 배율 = min(1280/4000, 800/3000) = 0.2667
        float s = BitmapLoader.requiredScale(4000, 3000, W, H, false, 1f);
        assertEquals(800f / 3000f, s, 1e-4);
        int sample = BitmapLoader.sampleSizeFor(s);
        assertEquals(2, sample); // 4로 줄이면 1000x750 → 화면 높이 800보다 작아져 흐려짐
        assertTrue(3000 / sample >= 800);
    }

    @Test
    public void coverModeNeedsLargerDecode() {
        float s = BitmapLoader.requiredScale(4000, 3000, W, H, true, 1f);
        assertEquals(1280f / 4000f, s, 1e-4);
        int sample = BitmapLoader.sampleSizeFor(s);
        assertTrue(4000 / sample >= W && 3000 / sample >= H);
    }

    @Test
    public void kenBurnsOverscanKeepsDetail() {
        float s = BitmapLoader.requiredScale(4000, 3000, W, H, true, 1.12f);
        int sample = BitmapLoader.sampleSizeFor(s);
        assertTrue(4000 / sample >= W * 1.12f);
    }

    @Test
    public void smallPhotosAreNeverUpscaledInDecode() {
        assertEquals(1f, BitmapLoader.requiredScale(640, 480, W, H, true, 1f), 0f);
        assertEquals(1, BitmapLoader.sampleSizeFor(1f));
    }

    @Test
    public void sampleSizeIsPowerOfTwo() {
        for (float s = 0.01f; s <= 1f; s += 0.01f) {
            int n = BitmapLoader.sampleSizeFor(s);
            assertEquals(0, n & (n - 1));
            assertTrue("decoded image must not be smaller than needed", 1f / n >= s - 1e-6);
        }
    }

    @Test
    public void rotationIsNormalized() {
        assertEquals(90, BitmapLoader.normalizeRotation(90));
        assertEquals(270, BitmapLoader.normalizeRotation(-90));
        assertEquals(0, BitmapLoader.normalizeRotation(360));
        assertEquals(0, BitmapLoader.normalizeRotation(45));
    }
}
