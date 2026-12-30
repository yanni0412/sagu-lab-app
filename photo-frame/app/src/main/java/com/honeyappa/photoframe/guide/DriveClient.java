package com.honeyappa.photoframe.guide;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UnsupportedEncodingException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.List;

/**
 * 구글 드라이브 "링크가 있는 모든 사용자" 공유 폴더를 API 키로 읽습니다.
 * 로그인이나 외부 라이브러리 없이 HTTPS 요청만 씁니다(안드로이드 5.0 이상).
 */
public final class DriveClient {

    public static final String DEFAULT_BASE = "https://www.googleapis.com/drive/v3";
    private static final int TIMEOUT_MS = 20_000;

    public static final class RemoteFile {
        public final String id;
        public final String name;
        public final String mimeType;
        public final long size;
        public final String createdTime;
        public final String modifiedTime;

        public RemoteFile(String id, String name, String mimeType, long size, String createdTime, String modifiedTime) {
            this.id = id;
            this.name = name;
            this.mimeType = mimeType;
            this.size = size;
            this.createdTime = createdTime;
            this.modifiedTime = modifiedTime;
        }
    }

    private final String base;
    private final String apiKey;
    private final String androidPackage;
    private final String androidCertSha1;

    /**
     * @param androidPackage  API 키를 "Android 앱"으로 제한했을 때 구글이 확인하는 값(없으면 null)
     * @param androidCertSha1 앱 서명 인증서 SHA-1(16진수, 없으면 null)
     */
    public DriveClient(String base, String apiKey, String androidPackage, String androidCertSha1) {
        this.base = base.endsWith("/") ? base.substring(0, base.length() - 1) : base;
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.androidPackage = androidPackage;
        this.androidCertSha1 = androidCertSha1;
    }

    /** 폴더가 있고 공개 링크로 읽을 수 있는지 확인하고, 폴더 이름을 돌려줍니다. */
    public String folderName(String folderId) throws GuideException {
        JSONObject o = getJson(base + "/files/" + enc(folderId)
                + "?fields=id,name,mimeType&supportsAllDrives=true&key=" + enc(apiKey));
        if (!"application/vnd.google-apps.folder".equals(o.optString("mimeType"))) {
            throw new GuideException("이 링크는 폴더가 아니에요. 드라이브 '폴더'의 공유 링크를 넣어 주세요.", false);
        }
        return o.optString("name", "");
    }

    /** 폴더 안의 파일들(최근에 올린 것부터, 최대 limit 개). */
    public List<RemoteFile> list(String folderId, int limit) throws GuideException {
        String q = "'" + folderId + "' in parents and trashed = false";
        String url = base + "/files?q=" + enc(q)
                + "&fields=" + enc("files(id,name,mimeType,size,createdTime,modifiedTime)")
                + "&orderBy=" + enc("createdTime desc")
                + "&pageSize=" + Math.max(1, Math.min(100, limit))
                + "&supportsAllDrives=true&includeItemsFromAllDrives=true"
                + "&key=" + enc(apiKey);
        JSONObject o = getJson(url);
        List<RemoteFile> out = new ArrayList<>();
        JSONArray arr = o.optJSONArray("files");
        if (arr == null) return out;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject f = arr.optJSONObject(i);
            if (f == null) continue;
            String id = f.optString("id", "");
            if (id.isEmpty()) continue;
            out.add(new RemoteFile(id, f.optString("name", ""), f.optString("mimeType", ""),
                    parseLong(f.optString("size", "0")), f.optString("createdTime", ""),
                    f.optString("modifiedTime", "")));
        }
        return out;
    }

    /** 파일 내용을 dest 로 받습니다. 중간에 끊기면 dest 를 지웁니다. */
    public void download(String fileId, File dest, long maxBytes) throws GuideException {
        HttpURLConnection c = null;
        OutputStream out = null;
        boolean ok = false;
        try {
            c = open(base + "/files/" + enc(fileId) + "?alt=media&supportsAllDrives=true&key=" + enc(apiKey));
            int code = c.getResponseCode();
            if (code != 200) throw errorFor(code, readError(c));
            InputStream in = c.getInputStream();
            out = new FileOutputStream(dest);
            byte[] buf = new byte[64 * 1024];
            long total = 0;
            int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > maxBytes) throw new GuideException("파일이 너무 커서 받지 않았어요.", true);
                out.write(buf, 0, n);
            }
            ok = true;
        } catch (IOException e) {
            throw new GuideException("인터넷 연결이 불안정해서 파일을 다 받지 못했어요.", e, false);
        } finally {
            if (out != null) {
                try {
                    out.close();
                } catch (IOException ignored) {
                }
            }
            if (c != null) c.disconnect();
            if (!ok) {
                //noinspection ResultOfMethodCallIgnored
                dest.delete();
            }
        }
    }

    private JSONObject getJson(String url) throws GuideException {
        HttpURLConnection c = null;
        try {
            c = open(url);
            int code = c.getResponseCode();
            if (code != 200) throw errorFor(code, readError(c));
            return new JSONObject(readAll(c.getInputStream(), 4 * 1024 * 1024));
        } catch (IOException e) {
            throw new GuideException("인터넷에 연결할 수 없어요. 와이파이를 확인해 주세요.", e, false);
        } catch (JSONException e) {
            throw new GuideException("구글 드라이브 응답을 읽지 못했어요.", e, false);
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private HttpURLConnection open(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(TIMEOUT_MS);
        c.setReadTimeout(TIMEOUT_MS);
        c.setRequestProperty("Accept", "application/json");
        if (androidPackage != null && !androidPackage.isEmpty()) {
            c.setRequestProperty("X-Android-Package", androidPackage);
        }
        if (androidCertSha1 != null && !androidCertSha1.isEmpty()) {
            c.setRequestProperty("X-Android-Cert", androidCertSha1);
        }
        return c;
    }

    /** 구글이 돌려준 오류를 사람이 알아들을 문장으로 바꿉니다. */
    static GuideException errorFor(int code, String body) {
        String b = body == null ? "" : body;
        if (b.contains("API key not valid") || b.contains("API_KEY_INVALID")) {
            return new GuideException("API 키가 올바르지 않아요. 복사할 때 빠진 글자가 없는지 확인해 주세요.", false);
        }
        if (b.contains("SERVICE_DISABLED") || b.contains("accessNotConfigured")
                || b.contains("has not been used in project")) {
            return new GuideException("구글 클라우드에서 'Google Drive API'를 사용 설정해 주세요.", false);
        }
        if (b.contains("API_KEY_ANDROID_APP_BLOCKED") || b.contains("API_KEY_SERVICE_BLOCKED")
                || b.contains("API_KEY_HTTP_REFERRER_BLOCKED") || b.contains("API_KEY_IP_ADDRESS_BLOCKED")) {
            return new GuideException("API 키의 '애플리케이션 제한' 설정이 이 액자를 막고 있어요.", false);
        }
        if (code == 404) {
            return new GuideException("폴더를 찾을 수 없어요. 폴더 공유를 '링크가 있는 모든 사용자'로 바꿔 주세요.", false);
        }
        if (code == 403 && (b.contains("rateLimit") || b.contains("RATE_LIMIT") || b.contains("quota"))) {
            return new GuideException("잠시 요청이 너무 많았어요. 조금 뒤에 다시 확인할게요.", false);
        }
        if (code == 403) return new GuideException("이 폴더나 파일을 읽을 권한이 없어요(공유 설정 확인).", false);
        if (code >= 500) return new GuideException("구글 드라이브가 잠시 응답하지 않아요. 조금 뒤에 다시 확인할게요.", false);
        return new GuideException("구글 드라이브 오류(" + code + ")", false);
    }

    private static String readError(HttpURLConnection c) {
        try {
            InputStream es = c.getErrorStream();
            return es == null ? "" : readAll(es, 64 * 1024);
        } catch (IOException e) {
            return "";
        }
    }

    static String readAll(InputStream in, int max) throws IOException {
        try {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) {
                bos.write(buf, 0, n);
                if (bos.size() > max) throw new IOException("response too large");
            }
            return bos.toString("UTF-8");
        } finally {
            in.close();
        }
    }

    private static String enc(String s) {
        try {
            return URLEncoder.encode(s, "UTF-8").replace("+", "%20");
        } catch (UnsupportedEncodingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static long parseLong(String s) {
        try {
            return Long.parseLong(s);
        } catch (NumberFormatException e) {
            return 0L;
        }
    }
}
