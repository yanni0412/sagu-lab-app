package com.honeyappa.photoframe.guide;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class GuideNamesTest {

    @Test
    public void kindOfRecognisesGuidesImagesAndVideos() {
        assertEquals(GuideNames.KIND_GUIDE, GuideNames.kindOf("TV 켜기.guide.zip", "application/zip", 23));
        // 휴대폰이 이름을 바꿔 저장해도 zip 이면 안내 후보
        assertEquals(GuideNames.KIND_GUIDE, GuideNames.kindOf("TV 켜기.guide (1).zip", "application/octet-stream", 23));
        assertEquals(GuideNames.KIND_GUIDE, GuideNames.kindOf("x", "application/x-zip-compressed", 23));
        assertEquals(GuideNames.KIND_IMAGE, GuideNames.kindOf("리모컨.jpg", "image/jpeg", 23));
        assertEquals(GuideNames.KIND_VIDEO, GuideNames.kindOf("화면녹화.mp4", "video/mp4", 23));
    }

    @Test
    public void kindOfSkipsUnsupported() {
        assertNull(GuideNames.kindOf("메모", "application/vnd.google-apps.document", 23));
        assertNull(GuideNames.kindOf("폴더", "application/vnd.google-apps.folder", 23));
        assertNull(GuideNames.kindOf("a.pdf", "application/pdf", 23));
        assertNull(GuideNames.kindOf("a.svg", "image/svg+xml", 23));
        assertNull("HEIC 는 안드로이드 9 미만에서 못 읽음", GuideNames.kindOf("a.heic", "image/heic", 23));
        assertEquals(GuideNames.KIND_IMAGE, GuideNames.kindOf("a.heic", "image/heic", 28));
    }

    @Test
    public void safeEntryNamesBlockPathTricks() {
        assertTrue(GuideNames.isSafeEntryName("step1.jpg"));
        assertTrue(GuideNames.isSafeEntryName("guide.json"));
        assertTrue(GuideNames.isSafeEntryName("a-b_c.webm"));
        assertFalse(GuideNames.isSafeEntryName("../evil.jpg"));
        assertFalse(GuideNames.isSafeEntryName("dir/step1.jpg"));
        assertFalse(GuideNames.isSafeEntryName("/abs.jpg"));
        assertFalse(GuideNames.isSafeEntryName("..hidden"));
        assertFalse(GuideNames.isSafeEntryName(".hidden"));
        assertFalse(GuideNames.isSafeEntryName("a..b"));
        assertFalse(GuideNames.isSafeEntryName("한글.jpg"));
        assertFalse(GuideNames.isSafeEntryName(""));
        assertFalse(GuideNames.isSafeEntryName(null));
    }

    @Test
    public void folderIdFromLinks() {
        String id = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";
        assertEquals(id, GuideNames.folderIdFrom("https://drive.google.com/drive/folders/" + id + "?usp=sharing"));
        assertEquals(id, GuideNames.folderIdFrom("https://drive.google.com/drive/u/0/folders/" + id));
        assertEquals(id, GuideNames.folderIdFrom("https://drive.google.com/open?id=" + id));
        assertEquals(id, GuideNames.folderIdFrom("  " + id + "\n"));
        assertNull(GuideNames.folderIdFrom("https://example.com/"));
        assertNull(GuideNames.folderIdFrom("짧음"));
        assertNull(GuideNames.folderIdFrom(""));
        assertNull(GuideNames.folderIdFrom(null));
    }

    @Test
    public void captionFromFileName() {
        assertEquals("빨간 버튼 누르세요", GuideNames.captionFromFileName("빨간_버튼_누르세요.jpg"));
        assertEquals("TV 외부입력 바꾸기", GuideNames.captionFromFileName("TV 외부입력 바꾸기.guide.zip"));
        assertEquals("TV 외부입력 바꾸기", GuideNames.captionFromFileName("TV 외부입력 바꾸기.guide (1).zip"));
        assertEquals("리모컨", GuideNames.captionFromFileName("리모컨 (2).png"));
        // 기기가 자동으로 붙인 이름은 안내 문장으로 쓰지 않음
        assertEquals("", GuideNames.captionFromFileName("IMG_1234.jpg"));
        assertEquals("", GuideNames.captionFromFileName("20261230_101500.jpg"));
        assertEquals("", GuideNames.captionFromFileName("Screenshot_20261230-101500_One UI Home.jpg"));
        assertEquals("", GuideNames.captionFromFileName("KakaoTalk_20261230_101500123.jpg"));
        assertEquals("", GuideNames.captionFromFileName("PXL_20261230_101500123.mp4"));
        assertEquals("", GuideNames.captionFromFileName(null));
    }

    @Test
    public void localMediaNameKeepsOnlySafeExtension() {
        assertEquals("image.jpg", GuideNames.localMediaName(GuideNames.KIND_IMAGE, "리모컨.JPG"));
        assertEquals("video.mp4", GuideNames.localMediaName(GuideNames.KIND_VIDEO, "화면 녹화.mp4"));
        assertEquals("image", GuideNames.localMediaName(GuideNames.KIND_IMAGE, "no-extension"));
        assertEquals("image", GuideNames.localMediaName(GuideNames.KIND_IMAGE, "evil.j/../pg"));
    }
}
