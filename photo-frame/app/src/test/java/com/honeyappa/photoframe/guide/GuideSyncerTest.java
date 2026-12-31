package com.honeyappa.photoframe.guide;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.After;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

public class GuideSyncerTest {

    private static final String FOLDER = "1FolderIdForTests_abcdefghij";
    private static final long NOW = 1_798_000_000_000L; // 2026년 12월 무렵

    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();

    private FakeDrive drive;
    private GuideStore store;

    @Before
    public void setUp() throws Exception {
        drive = new FakeDrive();
        store = new GuideStore(new File(tmp.getRoot(), "guides"));
    }

    @After
    public void tearDown() {
        drive.stop();
    }

    private GuideSyncer syncer(String key) {
        return new GuideSyncer(new DriveClient(drive.base(), key, "com.honeyappa.photoframe", "AB12"), store, 23);
    }

    private static String iso(long millis) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date(millis));
    }

    private void put(String id, String name, String mime, long createdAgoMs, byte[] body) {
        String t = iso(NOW - createdAgoMs);
        drive.folder(FOLDER).add(new FakeDrive.File(id, name, mime, t, t, body));
    }

    @Test
    public void firstSyncShowsOnlyRecentAsNew() throws Exception {
        put("old", "리모컨.jpg", "image/jpeg", 3 * 86_400_000L, new byte[]{9, 9});
        put("recent", "TV 켜기.guide.zip", "application/zip", 3_600_000L, TestZips.simpleGuide());

        GuideSyncer.Result r = syncer(FakeDrive.KEY).run(FOLDER, NOW);

        assertNull(r.error);
        assertEquals(2, r.downloaded);
        assertEquals(1, r.newUnseen);
        GuideStore.Item recent = store.find("recent");
        GuideStore.Item old = store.find("old");
        assertEquals("TV 켜기", recent.title);
        assertFalse("최근에 올린 안내는 새 안내로 띄움", recent.seen);
        assertTrue("연결 전부터 있던 오래된 파일은 조용히", old.seen);
        assertEquals("리모컨", old.title);
        assertEquals("image.jpg", old.file);
        assertTrue(new File(store.dirFor("recent"), "step1.jpg").isFile());
        assertTrue(new File(store.dirFor("old"), "image.jpg").isFile());
        assertTrue(store.read().firstSyncDone);
        assertEquals("최근 것이 목록 맨 위", "recent", store.items().get(0).id);
        assertTrue(drive.androidPackages.contains("com.honeyappa.photoframe"));
        assertEquals(1, store.unseenOldestFirst().size());
    }

    @Test
    public void laterSyncAddsNewRemovesDeletedAndSkipsUnchanged() throws Exception {
        put("a", "a.jpg", "image/jpeg", 5 * 86_400_000L, new byte[]{1});
        put("b", "b.jpg", "image/jpeg", 4 * 86_400_000L, new byte[]{2});
        syncer(FakeDrive.KEY).run(FOLDER, NOW);

        drive.folder(FOLDER).remove(0); // a 삭제
        put("c", "화면 녹화.mp4", "video/mp4", 4 * 86_400_000L, new byte[]{3}); // 오래된 날짜여도 첫 동기화 이후면 새 안내
        GuideSyncer.Result r = syncer(FakeDrive.KEY).run(FOLDER, NOW);

        assertNull(r.error);
        assertEquals(1, r.downloaded);
        assertEquals(1, r.removed);
        assertEquals(1, r.newUnseen);
        assertNull(store.find("a"));
        assertFalse(store.dirFor("a").exists());
        assertEquals("변경 없는 파일은 다시 받지 않음", 1, drive.downloadCount("b"));
        assertEquals("video", store.find("c").kind);
        assertEquals("화면 녹화", store.find("c").title);
    }

    @Test
    public void driveCopyOfAnOldGuideIsShownOnceAgain() throws Exception {
        // 사흘 전에 올려서 이미 본 안내
        put("orig", "TV 켜기.guide.zip", "application/zip", 3 * 86_400_000L, TestZips.simpleGuide());
        put("photo", "빨간_버튼_누르세요.jpg", "image/jpeg", 3 * 86_400_000L, new byte[]{7});
        syncer(FakeDrive.KEY).run(FOLDER, NOW);
        store.markSeen("orig");
        store.markSeen("photo");
        assertTrue(GuideAutoplay.pick(store.unseenOldestFirst(), NOW).play.isEmpty());

        // 드라이브 앱 '사본 만들기': 새 파일(새 ID, 지금 시각, 이름에 '사본' 표시)
        put("copy1", "TV 켜기.guide.zip의 사본", "application/octet-stream", 0, TestZips.simpleGuide());
        put("copy2", "Copy of 빨간_버튼_누르세요.jpg", "image/jpeg", 0, new byte[]{7});
        GuideSyncer.Result r = syncer(FakeDrive.KEY).run(FOLDER, NOW);
        assertEquals(2, r.downloaded);
        assertEquals("TV 켜기", store.find("copy1").title);
        assertEquals("빨간 버튼 누르세요", store.find("copy2").title);

        GuideAutoplay.Pick p = GuideAutoplay.pick(store.unseenOldestFirst(), NOW);
        assertEquals(2, p.play.size());
        assertTrue(p.play.contains("copy1") && p.play.contains("copy2"));
        assertFalse("원본은 다시 띄우지 않아요", p.play.contains("orig"));

        // 한 번 띄우면 끝: 다음 확인 때 다시 띄우지 않아요
        for (String id : p.play) store.markSeen(id);
        syncer(FakeDrive.KEY).run(FOLDER, NOW + 60_000);
        assertTrue(GuideAutoplay.pick(store.unseenOldestFirst(), NOW + 60_000).play.isEmpty());
        assertTrue(store.unseenOldestFirst().isEmpty());
    }

    @Test
    public void reuploadedFileIsDownloadedAgainAndShownAsNew() throws Exception {
        put("a", "a.jpg", "image/jpeg", 3_600_000L, new byte[]{1});
        syncer(FakeDrive.KEY).run(FOLDER, NOW);
        store.markSeen("a");
        drive.folder(FOLDER).get(0).modified = iso(NOW);
        drive.folder(FOLDER).get(0).body = new byte[]{1, 2};
        GuideSyncer.Result r = syncer(FakeDrive.KEY).run(FOLDER, NOW);
        assertEquals(1, r.downloaded);
        assertFalse(store.find("a").seen);
        assertEquals(2, drive.downloadCount("a"));
    }

    @Test
    public void brokenGuideIsReportedOnceAndNotRetried() throws Exception {
        put("bad", "망가짐.guide.zip", "application/zip", 60_000L, "not a zip".getBytes());
        put("ok", "ok.jpg", "image/jpeg", 60_000L, new byte[]{1});
        GuideSyncer.Result r1 = syncer(FakeDrive.KEY).run(FOLDER, NOW);
        assertNotNull(r1.error);
        assertTrue(r1.error.contains("망가짐.guide.zip"));
        assertEquals("다른 파일은 계속 받음", 1, r1.downloaded);

        GuideSyncer.Result r2 = syncer(FakeDrive.KEY).run(FOLDER, NOW);
        assertNull(r2.error);
        assertEquals(1, drive.downloadCount("bad"));
        assertEquals("bad", store.read().rejected.keySet().iterator().next());
    }

    @Test
    public void serverErrorIsRetriedLater() throws Exception {
        put("a", "a.jpg", "image/jpeg", 60_000L, new byte[]{1});
        drive.failDownloadsWith = 503;
        GuideSyncer.Result r1 = syncer(FakeDrive.KEY).run(FOLDER, NOW);
        assertNotNull(r1.error);
        assertTrue(store.read().rejected.isEmpty());
        assertFalse("받다 만 상태로는 첫 동기화 완료가 아님", store.read().firstSyncDone);

        drive.failDownloadsWith = 0;
        GuideSyncer.Result r2 = syncer(FakeDrive.KEY).run(FOLDER, NOW);
        assertNull(r2.error);
        assertEquals(1, r2.downloaded);
        assertFalse("최근 파일이므로 새 안내", store.find("a").seen);
    }

    @Test
    public void unsharedFolderExplainsSharing() {
        GuideSyncer.Result r = syncer(FakeDrive.KEY).run("1NotSharedFolder_abcdefghij", NOW);
        assertNotNull(r.error);
        assertTrue(r.error, r.error.contains("링크가 있는 모든 사용자"));
    }

    @Test
    public void wrongKeyExplainsKey() {
        put("a", "a.jpg", "image/jpeg", 60_000L, new byte[]{1});
        GuideSyncer.Result r = syncer("AIzaWrong").run(FOLDER, NOW);
        assertNotNull(r.error);
        assertTrue(r.error, r.error.contains("API 키"));
    }

    @Test
    public void changingFolderClearsOldGuides() throws Exception {
        put("a", "a.jpg", "image/jpeg", 60_000L, new byte[]{1});
        syncer(FakeDrive.KEY).run(FOLDER, NOW);
        assertTrue(store.dirFor("a").exists());

        String other = "1AnotherFolder_abcdefghijk";
        drive.folder(other).add(new FakeDrive.File("z", "z.jpg", "image/jpeg", iso(NOW), iso(NOW), new byte[]{1}));
        GuideSyncer.Result r = syncer(FakeDrive.KEY).run(other, NOW);
        assertNull(r.error);
        assertFalse(store.dirFor("a").exists());
        assertNull(store.find("a"));
        assertNotNull(store.find("z"));
        assertEquals(other, store.read().folderId);
    }

    @Test
    public void leftoverTempFilesAndOrphansAreCleaned() throws Exception {
        File root = store.root();
        assertTrue(new File(root, ".tmp_g_x").mkdirs());
        assertTrue(new File(root, "g_orphan").mkdirs());
        put("a", "a.jpg", "image/jpeg", 60_000L, new byte[]{1});
        syncer(FakeDrive.KEY).run(FOLDER, NOW);
        assertFalse(new File(root, ".tmp_g_x").exists());
        assertFalse(new File(root, "g_orphan").exists());
    }

    @Test
    public void parsesDriveTimestamps() {
        assertEquals(0L, GuideSyncer.parseRfc3339("garbage"));
        long t = GuideSyncer.parseRfc3339("2026-12-30T05:12:33.123Z");
        assertEquals(t - 123, GuideSyncer.parseRfc3339("2026-12-30T05:12:33Z"));
    }
}
