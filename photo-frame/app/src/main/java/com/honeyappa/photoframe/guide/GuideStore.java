package com.honeyappa.photoframe.guide;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/**
 * 태블릿에 받아 둔 안내 목록(guides/index.json)과 각 안내 폴더(guides/g_&lt;드라이브 파일 ID&gt;/)를 관리합니다.
 * 여러 스레드(동기화·화면)에서 각자 GuideStore 를 만들어 쓰므로, 모든 읽기/쓰기를 하나의 공용 잠금으로 묶습니다.
 */
public final class GuideStore {

    private static final Object LOCK = new Object();

    public static final class Item {
        public String id = "";
        public String name = "";       // 드라이브에서의 파일 이름
        public String kind = "";       // guide | image | video
        public String title = "";      // 목록·화면에 보일 제목
        public String file = "";       // 사진·영상: 폴더 안 파일 이름
        public String createdTime = "";
        public String modifiedTime = "";
        public long size;
        public long receivedAt;
        /** 누군가 화면을 눌러 확인했으면 true. */
        public boolean seen;
        /** 자동으로 한 번 띄웠으면 true(아무도 안 봤어도 1분마다 다시 띄우지 않게). */
        public boolean autoShown;

        JSONObject toJson() throws JSONException {
            JSONObject o = new JSONObject();
            o.put("id", id);
            o.put("name", name);
            o.put("kind", kind);
            o.put("title", title);
            o.put("file", file);
            o.put("createdTime", createdTime);
            o.put("modifiedTime", modifiedTime);
            o.put("size", size);
            o.put("receivedAt", receivedAt);
            o.put("seen", seen);
            o.put("autoShown", autoShown);
            return o;
        }

        static Item fromJson(JSONObject o) {
            Item i = new Item();
            i.id = o.optString("id", "");
            i.name = o.optString("name", "");
            i.kind = o.optString("kind", "");
            i.title = o.optString("title", "");
            i.file = o.optString("file", "");
            i.createdTime = o.optString("createdTime", "");
            i.modifiedTime = o.optString("modifiedTime", "");
            i.size = o.optLong("size", 0);
            i.receivedAt = o.optLong("receivedAt", 0);
            i.seen = o.optBoolean("seen", true);
            i.autoShown = o.optBoolean("autoShown", true);
            return i;
        }
    }

    /** index.json 의 내용 전체. */
    public static final class State {
        public final List<Item> items = new ArrayList<>();
        /** 쓸 수 없던 드라이브 파일: ID → 그때의 수정 시각. */
        public final Map<String, String> rejected = new HashMap<>();
        /** 처음 연결했을 때 이미 있던 파일을 한꺼번에 띄우지 않기 위한 표시. */
        public boolean firstSyncDone;
        /** 설정의 폴더가 바뀌면 예전 폴더의 안내를 지우기 위한 값. */
        public String folderId = "";
    }

    public interface Change {
        /** @return 저장할 필요가 있으면 true */
        boolean apply(State s);
    }

    private final File root;
    private final File index;

    public GuideStore(File root) {
        this.root = root;
        this.index = new File(root, "index.json");
    }

    public File root() {
        return root;
    }

    public File dirFor(String id) {
        return new File(root, safeDirName(id));
    }

    static String safeDirName(String id) {
        return "g_" + id.replaceAll("[^A-Za-z0-9_-]", "_");
    }

    public State read() {
        synchronized (LOCK) {
            return readLocked();
        }
    }

    private State readLocked() {
        State s = new State();
        if (!index.isFile()) return s;
        try {
            JSONObject o = new JSONObject(GuidePackage.readSmallFile(index));
            s.firstSyncDone = o.optBoolean("firstSyncDone", false);
            s.folderId = o.optString("folderId", "");
            JSONArray arr = o.optJSONArray("items");
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject j = arr.optJSONObject(i);
                    if (j == null) continue;
                    Item it = Item.fromJson(j);
                    if (!it.id.isEmpty()) s.items.add(it);
                }
            }
            JSONObject rej = o.optJSONObject("rejected");
            if (rej != null) {
                Iterator<String> keys = rej.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    s.rejected.put(k, rej.optString(k, ""));
                }
            }
        } catch (IOException | JSONException e) {
            return new State(); // 목록이 깨졌으면 처음부터 다시 받습니다.
        }
        sortNewestFirst(s.items);
        return s;
    }

    public void write(State s) throws IOException {
        synchronized (LOCK) {
            writeLocked(s);
        }
    }

    private void writeLocked(State s) throws IOException {
        if (!root.isDirectory() && !root.mkdirs()) throw new IOException("cannot create " + root);
        JSONObject o = new JSONObject();
        try {
            JSONArray arr = new JSONArray();
            for (Item i : s.items) arr.put(i.toJson());
            o.put("items", arr);
            JSONObject rej = new JSONObject();
            for (Map.Entry<String, String> e : s.rejected.entrySet()) rej.put(e.getKey(), e.getValue());
            o.put("rejected", rej);
            o.put("firstSyncDone", s.firstSyncDone);
            o.put("folderId", s.folderId);
        } catch (JSONException e) {
            throw new IOException(e);
        }
        File tmp = new File(root, "index.json.tmp");
        OutputStream out = new FileOutputStream(tmp);
        try {
            out.write(o.toString().getBytes("UTF-8"));
        } finally {
            out.close();
        }
        if (!tmp.renameTo(index)) {
            //noinspection ResultOfMethodCallIgnored
            index.delete();
            if (!tmp.renameTo(index)) throw new IOException("cannot write index");
        }
    }

    /** 읽고-바꾸고-쓰기를 한 번에(중간에 다른 스레드가 끼어들지 못하게). */
    public boolean update(Change change) {
        synchronized (LOCK) {
            State s = readLocked();
            if (!change.apply(s)) return false;
            try {
                writeLocked(s);
                return true;
            } catch (IOException e) {
                return false;
            }
        }
    }

    public List<Item> items() {
        return read().items;
    }

    public Item find(String id) {
        for (Item i : read().items) if (i.id.equals(id)) return i;
        return null;
    }

    public void markSeen(final String id) {
        update(new Change() {
            @Override
            public boolean apply(State s) {
                for (Item i : s.items) {
                    if (i.id.equals(id) && !(i.seen && i.autoShown)) {
                        i.seen = true;
                        i.autoShown = true;
                        return true;
                    }
                }
                return false;
            }
        });
    }

    public void markAutoShown(final List<String> ids) {
        update(new Change() {
            @Override
            public boolean apply(State s) {
                boolean changed = false;
                for (Item i : s.items) {
                    if (ids.contains(i.id) && !i.autoShown) {
                        i.autoShown = true;
                        changed = true;
                    }
                }
                return changed;
            }
        });
    }

    /** 아직 아무도 확인하지 않은 항목(오래된 것부터, 보여 줄 순서). */
    public List<Item> unseenOldestFirst() {
        List<Item> out = new ArrayList<>();
        for (Item i : read().items) if (!i.seen) out.add(i);
        Collections.reverse(out);
        return out;
    }

    static void sortNewestFirst(List<Item> items) {
        Collections.sort(items, new Comparator<Item>() {
            @Override
            public int compare(Item a, Item b) {
                // 드라이브의 RFC 3339 시각(모두 UTC, Z)은 글자 순서가 곧 시간 순서입니다.
                int c = b.createdTime.compareTo(a.createdTime);
                if (c != 0) return c;
                return a.receivedAt == b.receivedAt ? 0 : (b.receivedAt > a.receivedAt ? 1 : -1);
            }
        });
    }
}
