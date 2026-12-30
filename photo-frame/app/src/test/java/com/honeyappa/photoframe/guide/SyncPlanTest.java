package com.honeyappa.photoframe.guide;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class SyncPlanTest {

    private static DriveClient.RemoteFile f(String id, String name, String mime, String modified) {
        return new DriveClient.RemoteFile(id, name, mime, 100, "2026-12-30T00:00:00.000Z", modified);
    }

    private static GuideStore.Item local(String id, String modified) {
        GuideStore.Item i = new GuideStore.Item();
        i.id = id;
        i.modifiedTime = modified;
        return i;
    }

    private static final Map<String, String> NONE = Collections.emptyMap();

    @Test
    public void downloadsNewAndChangedKeepsSameDeletesGone() {
        List<DriveClient.RemoteFile> remote = Arrays.asList(
                f("new", "a.guide.zip", "application/zip", "m1"),
                f("changed", "b.jpg", "image/jpeg", "m2"),
                f("same", "c.mp4", "video/mp4", "m1"));
        List<GuideStore.Item> have = Arrays.asList(local("changed", "m1"), local("same", "m1"), local("gone", "m1"));
        SyncPlan p = SyncPlan.compute(remote, have, NONE, 30, 1000, 23);
        assertEquals(2, p.toDownload.size());
        assertEquals("new", p.toDownload.get(0).id);
        assertEquals("changed", p.toDownload.get(1).id);
        assertTrue(p.keep.contains("same"));
        assertEquals(Collections.singletonList("gone"), p.toDelete);
    }

    @Test
    public void skipsUnsupportedTooBigAndRejected() {
        List<DriveClient.RemoteFile> remote = new ArrayList<>();
        remote.add(f("doc", "메모", "application/vnd.google-apps.document", "m"));
        remote.add(new DriveClient.RemoteFile("big", "big.mp4", "video/mp4", 5000, "", "m"));
        remote.add(f("bad", "broken.zip", "application/zip", "m1"));
        remote.add(f("bad2", "broken2.zip", "application/zip", "m2"));
        Map<String, String> rejected = new HashMap<>();
        rejected.put("bad", "m1");   // 같은 파일 → 건너뜀
        rejected.put("bad2", "m1");  // 고쳐서 다시 올림(수정 시각 바뀜) → 다시 받음
        SyncPlan p = SyncPlan.compute(remote, Collections.<GuideStore.Item>emptyList(), rejected, 30, 1000, 23);
        assertEquals(1, p.toDownload.size());
        assertEquals("bad2", p.toDownload.get(0).id);
    }

    @Test
    public void keepsOnlyNewestN() {
        List<DriveClient.RemoteFile> remote = new ArrayList<>();
        for (int i = 0; i < 5; i++) remote.add(f("id" + i, i + ".jpg", "image/jpeg", "m"));
        List<GuideStore.Item> have = Collections.singletonList(local("id4", "m"));
        SyncPlan p = SyncPlan.compute(remote, have, NONE, 3, 1000, 23);
        assertEquals(3, p.toDownload.size());
        assertEquals("가장 오래된 것은 밀려남", Collections.singletonList("id4"), p.toDelete);
    }
}
