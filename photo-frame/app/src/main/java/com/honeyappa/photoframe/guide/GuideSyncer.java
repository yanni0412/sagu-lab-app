package com.honeyappa.photoframe.guide;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;

/**
 * 드라이브 폴더 → 태블릿 동기화 한 번. 안드로이드에 의존하지 않아 가짜 서버로 시험할 수 있습니다.
 */
public final class GuideSyncer {

    public static final int MAX_ITEMS = 30;
    public static final long MAX_FILE_BYTES = 300L * 1024 * 1024;
    /** 처음 연결할 때, 이보다 최근에 올린 안내는 "새 안내"로 띄웁니다. */
    public static final long RECENT_ON_FIRST_SYNC_MS = 24L * 60 * 60 * 1000;
    private static final long FREE_SPACE_MARGIN = 200L * 1024 * 1024;

    public static final class Result {
        /** 이번에 새로 받은 "아직 안 본" 항목 수. */
        public int newUnseen;
        public int downloaded;
        public int removed;
        public int remoteCount;
        /** 문제가 있었으면 사람이 읽을 문장, 없으면 null. */
        public String error;
    }

    private final DriveClient drive;
    private final GuideStore store;
    private final int sdkInt;

    public GuideSyncer(DriveClient drive, GuideStore store, int sdkInt) {
        this.drive = drive;
        this.store = store;
        this.sdkInt = sdkInt;
    }

    public Result run(final String folderId, final long nowMillis) {
        Result r = new Result();
        File root = store.root();
        if (!root.isDirectory() && !root.mkdirs()) {
            r.error = "저장 공간에 폴더를 만들 수 없어요.";
            return r;
        }
        cleanLeftovers(root);

        // 폴더를 바꾸면 예전 폴더의 안내는 지웁니다.
        GuideStore.State s = store.read();
        if (!folderId.equals(s.folderId)) {
            for (GuideStore.Item i : s.items) GuidePackage.deleteRecursive(store.dirFor(i.id));
            GuideStore.State fresh = new GuideStore.State();
            fresh.folderId = folderId;
            try {
                store.write(fresh);
            } catch (IOException e) {
                r.error = "저장 공간에 쓸 수 없어요.";
                return r;
            }
            s = fresh;
        }
        removeOrphanDirs(root, s);

        final List<DriveClient.RemoteFile> remote;
        try {
            remote = drive.list(folderId, 100);
            if (remote.isEmpty()) {
                // 공유하지 않은 폴더도 "빈 목록"으로 보이므로, 폴더를 직접 읽어 확인합니다.
                drive.folderName(folderId);
            }
        } catch (GuideException e) {
            r.error = e.getMessage();
            return r;
        }
        r.remoteCount = remote.size();

        SyncPlan plan = SyncPlan.compute(remote, s.items, s.rejected, MAX_ITEMS, MAX_FILE_BYTES, sdkInt);
        final boolean firstSync = !s.firstSyncDone;

        // 1) 드라이브에서 지워졌거나 오래되어 밀려난 것 정리
        if (!plan.toDelete.isEmpty()) {
            final Set<String> del = new HashSet<>(plan.toDelete);
            for (String id : del) GuidePackage.deleteRecursive(store.dirFor(id));
            store.update(new GuideStore.Change() {
                @Override
                public boolean apply(GuideStore.State st) {
                    Iterator<GuideStore.Item> it = st.items.iterator();
                    boolean changed = false;
                    while (it.hasNext()) {
                        if (del.contains(it.next().id)) {
                            it.remove();
                            changed = true;
                        }
                    }
                    return changed;
                }
            });
            r.removed = del.size();
        }

        // 2) 새 파일 받기(최근 것부터)
        for (final DriveClient.RemoteFile f : plan.toDownload) {
            if (root.getUsableSpace() < f.size * 2 + FREE_SPACE_MARGIN) {
                r.error = "태블릿 저장 공간이 부족해서 새 안내를 받지 못했어요.";
                break;
            }
            final GuideStore.Item item;
            try {
                item = fetch(f, nowMillis);
            } catch (GuideException e) {
                if (e.permanent) {
                    // 잘못된 파일: 기억해 두고 다시 받지 않습니다(파일이 바뀌면 다시 시도).
                    store.update(new GuideStore.Change() {
                        @Override
                        public boolean apply(GuideStore.State st) {
                            st.rejected.put(f.id, f.modifiedTime);
                            return true;
                        }
                    });
                    r.error = "'" + f.name + "' — " + e.getMessage();
                    continue;
                }
                r.error = e.getMessage();
                break; // 인터넷 문제면 다음 확인 때 이어서 받습니다.
            }
            boolean quietOld = firstSync && !isRecent(f.createdTime, nowMillis);
            item.seen = quietOld;
            item.autoShown = quietOld;
            store.update(new GuideStore.Change() {
                @Override
                public boolean apply(GuideStore.State st) {
                    Iterator<GuideStore.Item> it = st.items.iterator();
                    while (it.hasNext()) if (it.next().id.equals(item.id)) it.remove();
                    st.items.add(item);
                    GuideStore.sortNewestFirst(st.items);
                    return true;
                }
            });
            r.downloaded++;
            if (!item.seen) r.newUnseen++;
        }

        // 3) 첫 동기화 완료 표시, 드라이브에서 사라진 "잘못된 파일" 기록 정리
        final Set<String> remoteIds = new HashSet<>();
        for (DriveClient.RemoteFile f : remote) remoteIds.add(f.id);
        final boolean finished = r.error == null || plan.toDownload.isEmpty();
        store.update(new GuideStore.Change() {
            @Override
            public boolean apply(GuideStore.State st) {
                boolean changed = st.rejected.keySet().retainAll(remoteIds);
                if (finished && !st.firstSyncDone) {
                    st.firstSyncDone = true;
                    changed = true;
                }
                return changed;
            }
        });
        return r;
    }

    private GuideStore.Item fetch(DriveClient.RemoteFile f, long nowMillis) throws GuideException {
        File root = store.root();
        String safe = GuideStore.safeDirName(f.id);
        File tmpDir = new File(root, ".tmp_" + safe);
        GuidePackage.deleteRecursive(tmpDir);
        if (!tmpDir.mkdirs()) throw new GuideException("저장 공간에 폴더를 만들 수 없어요.", false);
        String kind = GuideNames.kindOf(f.name, f.mimeType, sdkInt);
        GuideStore.Item item = new GuideStore.Item();
        item.id = f.id;
        item.name = f.name;
        item.kind = kind;
        item.createdTime = f.createdTime;
        item.modifiedTime = f.modifiedTime;
        item.size = f.size;
        item.receivedAt = nowMillis;
        try {
            if (GuideNames.KIND_GUIDE.equals(kind)) {
                File zip = new File(root, ".dl_" + safe + ".zip");
                try {
                    drive.download(f.id, zip, MAX_FILE_BYTES);
                    InputStream in = new BufferedInputStream(new FileInputStream(zip));
                    GuideManifest m;
                    try {
                        m = GuidePackage.extract(in, tmpDir);
                    } finally {
                        in.close();
                    }
                    item.title = !m.title.isEmpty() ? m.title : fallbackTitle(f.name, "안내");
                } finally {
                    //noinspection ResultOfMethodCallIgnored
                    zip.delete();
                }
            } else {
                String local = GuideNames.localMediaName(kind, f.name);
                drive.download(f.id, new File(tmpDir, local), MAX_FILE_BYTES);
                item.file = local;
                item.title = fallbackTitle(f.name, GuideNames.KIND_VIDEO.equals(kind) ? "영상 안내" : "사진 안내");
            }
            File dest = store.dirFor(f.id);
            GuidePackage.deleteRecursive(dest);
            if (!tmpDir.renameTo(dest)) throw new GuideException("받은 파일을 저장하지 못했어요.", false);
            return item;
        } catch (IOException e) {
            throw new GuideException("받은 파일을 열지 못했어요.", e, false);
        } finally {
            GuidePackage.deleteRecursive(tmpDir);
        }
    }

    private static String fallbackTitle(String fileName, String generic) {
        String t = GuideNames.captionFromFileName(fileName);
        return t.isEmpty() ? generic : t;
    }

    /** 이전에 받다가 끊긴 임시 파일(.tmp_, .dl_)을 지웁니다. */
    private static void cleanLeftovers(File root) {
        File[] list = root.listFiles();
        if (list == null) return;
        for (File f : list) {
            if (f.getName().startsWith(".tmp_") || f.getName().startsWith(".dl_")) GuidePackage.deleteRecursive(f);
        }
    }

    /** 목록에 없는 안내 폴더(저장 도중 꺼졌을 때 생김)를 지웁니다. */
    private void removeOrphanDirs(File root, GuideStore.State s) {
        Set<String> keep = new HashSet<>();
        for (GuideStore.Item i : s.items) keep.add(GuideStore.safeDirName(i.id));
        File[] list = root.listFiles();
        if (list == null) return;
        for (File f : list) {
            if (f.isDirectory() && f.getName().startsWith("g_") && !keep.contains(f.getName())) {
                GuidePackage.deleteRecursive(f);
            }
        }
    }

    static boolean isRecent(String rfc3339, long nowMillis) {
        long t = parseRfc3339(rfc3339);
        return t > 0 && nowMillis - t < RECENT_ON_FIRST_SYNC_MS;
    }

    /** "2026-12-30T05:12:33.123Z" → 밀리초. 읽지 못하면 0. */
    public static long parseRfc3339(String s) {
        if (s == null || s.isEmpty()) return 0;
        String[] patterns = {"yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", "yyyy-MM-dd'T'HH:mm:ss'Z'"};
        for (String p : patterns) {
            SimpleDateFormat f = new SimpleDateFormat(p, Locale.US);
            f.setTimeZone(TimeZone.getTimeZone("UTC"));
            f.setLenient(false);
            try {
                return f.parse(s).getTime();
            } catch (ParseException ignored) {
            }
        }
        return 0;
    }

    /** 테스트용: 남아 있는 안내 폴더 이름들. */
    static List<String> dirNames(File root) {
        List<String> out = new ArrayList<>();
        String[] names = root.list();
        if (names != null) for (String n : names) out.add(n);
        return out;
    }
}
