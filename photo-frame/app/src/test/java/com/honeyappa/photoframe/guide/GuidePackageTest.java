package com.honeyappa.photoframe.guide;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.nio.file.Files;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

public class GuidePackageTest {

    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();

    @Test
    public void extractsAndReloads() throws Exception {
        File dir = new File(tmp.getRoot(), "g");
        GuideManifest m = GuidePackage.extract(new ByteArrayInputStream(TestZips.simpleGuide()), dir);
        assertEquals("TV 켜기", m.title);
        assertArrayEquals(new byte[]{1, 2, 3}, Files.readAllBytes(new File(dir, "step1.jpg").toPath()));
        assertTrue(new File(dir, "guide.json").isFile());
        GuideManifest again = GuidePackage.load(dir);
        assertEquals("빨간 버튼", again.steps.get(0).text);
    }

    /** 웹 제작기(guide-maker/index.html)가 실제로 만든 파일(압축 없이 저장한 zip, m4a 녹음 포함)을 읽을 수 있어야 합니다. */
    @Test
    public void readsZipMadeByWebMaker() throws Exception {
        File dir = new File(tmp.getRoot(), "web");
        java.io.InputStream in = getClass().getResourceAsStream("/web-maker-sample.guide.zip");
        assertTrue("test resource missing", in != null);
        GuideManifest m;
        try {
            m = GuidePackage.extract(in, dir);
        } finally {
            in.close();
        }
        assertEquals("사진 회전 테스트", m.title);
        assertEquals(2, m.steps.size());
        GuideManifest.Step first = m.steps.get(0);
        assertEquals("step1.jpg", first.image);
        assertEquals("step1.m4a", first.audio);
        assertEquals("빨간 버튼을 누르세요", first.text);
        assertEquals(1, first.marks.size());
        assertEquals(0.5f, first.marks.get(0).x, 0.01f);
        assertTrue(new File(dir, "step1.m4a").length() > 1000);
        assertEquals("잘하셨어요!", m.steps.get(1).text);
    }

    @Test
    public void ignoresPathTraversalEntries() throws Exception {
        File dir = new File(tmp.getRoot(), "g");
        byte[] zip = TestZips.zip(TestZips.entries(
                "../escaped.jpg", "x",
                "sub/inner.jpg", "y",
                "guide.json", TestZips.SIMPLE_MANIFEST,
                "step1.jpg", "img"));
        GuidePackage.extract(new ByteArrayInputStream(zip), dir);
        assertFalse(new File(tmp.getRoot(), "escaped.jpg").exists());
        assertFalse(new File(dir, "sub").exists());
        assertTrue(new File(dir, "step1.jpg").isFile());
    }

    @Test
    public void manifestPointingToDroppedEntryFails() throws Exception {
        File dir = new File(tmp.getRoot(), "g");
        String json = "{\"steps\":[{\"image\":\"../escaped.jpg\",\"text\":\"a\"}]}";
        byte[] zip = TestZips.zip(TestZips.entries("guide.json", json, "../escaped.jpg", "x"));
        expectFail(zip, dir);
        assertEquals("실패하면 폴더를 비움", 0, dir.list().length);
    }

    @Test
    public void missingManifestFails() throws Exception {
        expectFail(TestZips.zip(TestZips.entries("step1.jpg", "img")), new File(tmp.getRoot(), "g"));
    }

    @Test
    public void notAZipFails() {
        expectFail("this is not a zip".getBytes(), new File(tmp.getRoot(), "g"));
    }

    @Test
    public void oversizedEntryIsRejected() throws Exception {
        // 40MB 가 넘는 0 으로 된 파일(압축하면 아주 작음): "압축 폭탄" 방지 확인
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        ZipOutputStream z = new ZipOutputStream(bos);
        z.putNextEntry(new ZipEntry("guide.json"));
        z.write(TestZips.SIMPLE_MANIFEST.getBytes(TestZips.UTF8));
        z.closeEntry();
        z.putNextEntry(new ZipEntry("step1.jpg"));
        byte[] chunk = new byte[1024 * 1024];
        for (int i = 0; i < 41; i++) z.write(chunk);
        z.closeEntry();
        z.close();
        File dir = new File(tmp.getRoot(), "g");
        expectFail(bos.toByteArray(), dir);
        assertEquals(0, dir.list().length);
    }

    private static void expectFail(byte[] zip, File dir) {
        try {
            GuidePackage.extract(new ByteArrayInputStream(zip), dir);
            fail("should fail");
        } catch (GuideException e) {
            assertTrue(e.permanent);
        }
    }
}
