package com.honeyappa.photoframe;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 태블릿에 저장된 사진을 안드로이드 미디어 목록(MediaStore)에서 찾아옵니다.
 * USB로 복사하거나 SD카드에 넣은 사진도 자동으로 이 목록에 올라옵니다.
 */
final class PhotoLibrary {

    /** 이보다 작은 그림(아이콘, 스티커 등)은 액자에 띄우지 않습니다. */
    static final int MIN_EDGE_PX = 320;

    private PhotoLibrary() {
    }

    /** 필요할 때만 읽습니다(클래스가 로드될 때 안드로이드 기능을 건드리지 않아 PC에서 테스트 가능). */
    private static Uri images() {
        return MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
    }

    static final class Photo {
        final long id;
        final int orientation;
        final long dateTaken; // 밀리초, 모르면 0
        final long dateAddedMs;
        final String name;

        Photo(long id, int orientation, long dateTaken, long dateAddedMs, String name) {
            this.id = id;
            this.orientation = orientation;
            this.dateTaken = dateTaken;
            this.dateAddedMs = dateAddedMs;
            this.name = name == null ? "" : name;
        }

        Uri uri() {
            return ContentUris.withAppendedId(images(), id);
        }

        long bestDate() {
            return dateTaken > 0 ? dateTaken : dateAddedMs;
        }
    }

    static final class Album {
        final String id;
        final String name;
        int count;

        Album(String id, String name) {
            this.id = id;
            this.name = name == null || name.isEmpty() ? "(이름 없음)" : name;
        }
    }

    /** 사진이 들어 있는 폴더(앨범) 목록. 사진이 많은 순서로 정렬합니다. */
    static List<Album> queryAlbums(ContentResolver cr) {
        String[] projection = {
                MediaStore.Images.ImageColumns.BUCKET_ID,
                MediaStore.Images.ImageColumns.BUCKET_DISPLAY_NAME,
                MediaStore.Images.ImageColumns.WIDTH,
                MediaStore.Images.ImageColumns.HEIGHT,
                MediaStore.Images.ImageColumns.MIME_TYPE,
        };
        Map<String, Album> map = new LinkedHashMap<>();
        Cursor c = null;
        try {
            c = cr.query(images(), projection, null, null, null);
            if (c == null) return new ArrayList<>();
            while (c.moveToNext()) {
                if (!isUsable(c.getInt(2), c.getInt(3), c.getString(4))) continue;
                String id = c.getString(0);
                if (id == null) continue;
                Album a = map.get(id);
                if (a == null) {
                    a = new Album(id, c.getString(1));
                    map.put(id, a);
                }
                a.count++;
            }
        } catch (RuntimeException e) {
            // 권한이 없거나 미디어 DB를 읽을 수 없을 때
            return new ArrayList<>();
        } finally {
            if (c != null) c.close();
        }
        List<Album> list = new ArrayList<>(map.values());
        Collections.sort(list, new Comparator<Album>() {
            @Override
            public int compare(Album a, Album b) {
                if (a.count != b.count) return a.count > b.count ? -1 : 1;
                return a.name.compareToIgnoreCase(b.name);
            }
        });
        return list;
    }

    /**
     * 사진 목록을 가져옵니다.
     *
     * @param albumIds 비어 있으면 "모든 사진"(단, 스크린샷 폴더는 뺌)
     */
    static List<Photo> queryPhotos(ContentResolver cr, Set<String> albumIds, String order) {
        String[] projection = {
                MediaStore.Images.ImageColumns._ID,
                MediaStore.Images.ImageColumns.ORIENTATION,
                MediaStore.Images.ImageColumns.DATE_TAKEN,
                MediaStore.Images.ImageColumns.DATE_ADDED,
                MediaStore.Images.ImageColumns.DISPLAY_NAME,
                MediaStore.Images.ImageColumns.WIDTH,
                MediaStore.Images.ImageColumns.HEIGHT,
                MediaStore.Images.ImageColumns.MIME_TYPE,
                MediaStore.Images.ImageColumns.BUCKET_ID,
                MediaStore.Images.ImageColumns.BUCKET_DISPLAY_NAME,
        };
        List<Photo> photos = new ArrayList<>();
        Cursor c = null;
        try {
            c = cr.query(images(), projection, null, null, null);
            if (c == null) return photos;
            while (c.moveToNext()) {
                if (!isUsable(c.getInt(5), c.getInt(6), c.getString(7))) continue;
                String bucketId = c.getString(8);
                if (albumIds.isEmpty()) {
                    if (isScreenshotAlbum(c.getString(9))) continue;
                } else if (bucketId == null || !albumIds.contains(bucketId)) {
                    continue;
                }
                photos.add(new Photo(
                        c.getLong(0),
                        c.getInt(1),
                        c.getLong(2),
                        c.getLong(3) * 1000L,
                        c.getString(4)));
            }
        } catch (RuntimeException e) {
            return new ArrayList<>();
        } finally {
            if (c != null) c.close();
        }
        sort(photos, order);
        return photos;
    }

    static void sort(List<Photo> photos, String order) {
        Comparator<Photo> cmp;
        if (Prefs.ORDER_NEWEST.equals(order)) {
            cmp = new Comparator<Photo>() {
                @Override
                public int compare(Photo a, Photo b) {
                    return compareLong(b.bestDate(), a.bestDate());
                }
            };
        } else if (Prefs.ORDER_OLDEST.equals(order)) {
            cmp = new Comparator<Photo>() {
                @Override
                public int compare(Photo a, Photo b) {
                    return compareLong(a.bestDate(), b.bestDate());
                }
            };
        } else if (Prefs.ORDER_NAME.equals(order)) {
            cmp = new Comparator<Photo>() {
                @Override
                public int compare(Photo a, Photo b) {
                    int r = a.name.compareToIgnoreCase(b.name);
                    return r != 0 ? r : compareLong(a.id, b.id);
                }
            };
        } else {
            // 섞기 모드는 Playlist 가 섞습니다. 기준 순서만 고정해 둡니다.
            cmp = new Comparator<Photo>() {
                @Override
                public int compare(Photo a, Photo b) {
                    return compareLong(a.id, b.id);
                }
            };
        }
        Collections.sort(photos, cmp);
    }

    static boolean isUsable(int width, int height, String mime) {
        // 크기를 모르는(0) 사진은 일단 통과시키고, 열 때 실패하면 건너뜁니다.
        if (width > 0 && height > 0 && Math.min(width, height) < MIN_EDGE_PX) return false;
        if (mime == null) return true;
        String m = mime.toLowerCase(Locale.ROOT);
        if (!m.startsWith("image/")) return false;
        // HEIC 사진은 안드로이드 9(API 28)부터 열 수 있습니다. SM-T536(6.0.1)에서는 건너뜁니다.
        if ((m.contains("heic") || m.contains("heif")) && Build.VERSION.SDK_INT < 28) return false;
        return true;
    }

    static boolean isScreenshotAlbum(String bucketName) {
        if (bucketName == null) return false;
        String n = bucketName.toLowerCase(Locale.ROOT);
        return n.contains("screenshot") || n.contains("스크린샷") || n.contains("screen capture")
                || n.contains("screencapture") || n.contains("캡처");
    }

    private static int compareLong(long a, long b) {
        return a < b ? -1 : (a == b ? 0 : 1);
    }
}
