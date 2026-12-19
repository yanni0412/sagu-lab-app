package com.honeyappa.photoframe;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;

import org.junit.Test;

public class PhotoLibraryTest {

    @Test
    public void screenshotAlbumsAreRecognized() {
        assertTrue(PhotoLibrary.isScreenshotAlbum("Screenshots"));
        assertTrue(PhotoLibrary.isScreenshotAlbum("스크린샷"));
        assertTrue(PhotoLibrary.isScreenshotAlbum("화면 캡처"));
        assertFalse(PhotoLibrary.isScreenshotAlbum("Camera"));
        assertFalse(PhotoLibrary.isScreenshotAlbum("가족 여행"));
        assertFalse(PhotoLibrary.isScreenshotAlbum(null));
    }

    @Test
    public void tinyImagesAndNonImagesAreSkipped() {
        assertFalse(PhotoLibrary.isUsable(120, 120, "image/png"));
        assertTrue(PhotoLibrary.isUsable(4000, 3000, "image/jpeg"));
        assertTrue(PhotoLibrary.isUsable(0, 0, "image/jpeg")); // 크기 모름 → 일단 시도
        assertFalse(PhotoLibrary.isUsable(4000, 3000, "video/mp4"));
        assertTrue(PhotoLibrary.isUsable(4000, 3000, null));
    }

    @Test
    public void sortsByDateTakenThenAdded() {
        List<PhotoLibrary.Photo> list = new ArrayList<>();
        list.add(new PhotoLibrary.Photo(1, 0, 3000, 0, "c.jpg"));
        list.add(new PhotoLibrary.Photo(2, 0, 0, 5000, "a.jpg")); // 촬영일 없음 → 추가일 사용
        list.add(new PhotoLibrary.Photo(3, 0, 1000, 0, "B.jpg"));

        PhotoLibrary.sort(list, Prefs.ORDER_NEWEST);
        assertEquals(2, list.get(0).id);
        assertEquals(3, list.get(2).id);

        PhotoLibrary.sort(list, Prefs.ORDER_OLDEST);
        assertEquals(3, list.get(0).id);

        PhotoLibrary.sort(list, Prefs.ORDER_NAME);
        assertEquals("a.jpg", list.get(0).name);
        assertEquals("B.jpg", list.get(1).name);
    }

    @Test
    public void parseIntFallsBack() {
        assertEquals(20, Prefs.parseInt("20", 5));
        assertEquals(5, Prefs.parseInt("abc", 5));
        assertEquals(5, Prefs.parseInt(null, 5));
        assertEquals(-1, Prefs.parseInt(" -1 ", 0));
    }
}
