package com.honeyappa.photoframe.guide;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.Charset;
import java.util.HashSet;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * .guide.zip 을 안전하게 풉니다.
 * - 이름에 폴더(/)나 ".." 가 있는 파일은 무시(다른 폴더를 덮어쓰지 못하게)
 * - 파일 하나·전체 크기·개수에 한도를 둬서 "압축 폭탄"을 막음
 */
public final class GuidePackage {

    public static final long MAX_ENTRY_BYTES = 40L * 1024 * 1024;
    public static final long MAX_TOTAL_BYTES = 250L * 1024 * 1024;
    public static final int MAX_ENTRIES = 300;

    private static final Charset UTF8 = Charset.forName("UTF-8");

    private GuidePackage() {
    }

    /** destDir 에 풀고 guide.json 을 읽어 돌려줍니다. 실패하면 destDir 은 비워 둡니다. */
    public static GuideManifest extract(InputStream in, File destDir) throws GuideException {
        if (!destDir.isDirectory() && !destDir.mkdirs()) {
            throw new GuideException("저장 공간에 폴더를 만들 수 없어요.", false);
        }
        Set<String> files = new HashSet<>();
        String manifestJson = null;
        long total = 0;
        int count = 0;
        byte[] buf = new byte[64 * 1024];
        try {
            ZipInputStream zin = new ZipInputStream(in);
            ZipEntry e;
            while ((e = zin.getNextEntry()) != null) {
                if (++count > MAX_ENTRIES) throw new GuideException("안내 묶음에 파일이 너무 많아요.");
                if (e.isDirectory()) continue;
                String name = e.getName();
                if (!GuideNames.isSafeEntryName(name)) continue; // 위험하거나 모르는 이름은 버림
                boolean isManifest = GuideManifest.FILE_NAME.equals(name);
                OutputStream out = isManifest ? new ByteArrayOutputStream() : new FileOutputStream(new File(destDir, name));
                long size = 0;
                try {
                    int n;
                    while ((n = zin.read(buf)) > 0) {
                        size += n;
                        total += n;
                        if (size > MAX_ENTRY_BYTES) throw new GuideException("안내 안의 파일이 너무 커요: " + name);
                        if (total > MAX_TOTAL_BYTES) throw new GuideException("안내 묶음이 너무 커요.");
                        out.write(buf, 0, n);
                    }
                } finally {
                    out.close();
                }
                if (isManifest) {
                    manifestJson = new String(((ByteArrayOutputStream) out).toByteArray(), UTF8);
                } else {
                    files.add(name);
                }
            }
            if (manifestJson == null) throw new GuideException("안내 묶음에 guide.json 이 없어요.");
            GuideManifest m = GuideManifest.parse(manifestJson, files);
            writeManifest(destDir, manifestJson);
            return m;
        } catch (IOException io) {
            deleteChildren(destDir);
            throw new GuideException("안내 묶음을 풀지 못했어요(파일이 손상되었을 수 있어요).", io);
        } catch (GuideException ge) {
            deleteChildren(destDir);
            throw ge;
        }
    }

    /** 이미 풀어 둔 폴더에서 다시 읽습니다. */
    public static GuideManifest load(File dir) throws GuideException {
        File f = new File(dir, GuideManifest.FILE_NAME);
        try {
            String json = readSmallFile(f);
            Set<String> files = new HashSet<>();
            String[] names = dir.list();
            if (names != null) {
                for (String n : names) if (!GuideManifest.FILE_NAME.equals(n)) files.add(n);
            }
            return GuideManifest.parse(json, files);
        } catch (IOException e) {
            throw new GuideException("저장된 안내를 읽지 못했어요.", e, true);
        }
    }

    static String readSmallFile(File f) throws IOException {
        if (f.length() > 2 * 1024 * 1024) throw new IOException("too large");
        InputStream in = new java.io.FileInputStream(f);
        try {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            int n;
            while ((n = in.read(b)) > 0) bos.write(b, 0, n);
            return new String(bos.toByteArray(), UTF8);
        } finally {
            in.close();
        }
    }

    private static void writeManifest(File dir, String json) throws IOException {
        OutputStream out = new FileOutputStream(new File(dir, GuideManifest.FILE_NAME));
        try {
            out.write(json.getBytes(UTF8));
        } finally {
            out.close();
        }
    }

    public static void deleteChildren(File dir) {
        File[] list = dir.listFiles();
        if (list == null) return;
        for (File f : list) deleteRecursive(f);
    }

    public static void deleteRecursive(File f) {
        File[] list = f.listFiles();
        if (list != null) for (File c : list) deleteRecursive(c);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }
}
