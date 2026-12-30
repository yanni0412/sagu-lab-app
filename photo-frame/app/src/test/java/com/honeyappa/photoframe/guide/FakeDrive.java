package com.honeyappa.photoframe.guide;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

/** 구글 드라이브 v3 의 아주 작은 흉내(테스트용, 127.0.0.1 에서만). */
final class FakeDrive implements HttpHandler {

    static final String KEY = "AIzaTestKey";

    static final class File {
        final String id;
        final String name;
        final String mime;
        final String created;
        String modified;
        byte[] body;

        File(String id, String name, String mime, String created, String modified, byte[] body) {
            this.id = id;
            this.name = name;
            this.mime = mime;
            this.created = created;
            this.modified = modified;
            this.body = body;
        }
    }

    final Map<String, List<File>> folders = new HashMap<>();
    final Map<String, AtomicInteger> downloads = new LinkedHashMap<>();
    final List<String> androidPackages = new ArrayList<>();
    volatile int failDownloadsWith;
    private final HttpServer server;

    FakeDrive() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/drive/v3/files", this);
        server.start();
    }

    String base() {
        return "http://127.0.0.1:" + server.getAddress().getPort() + "/drive/v3";
    }

    void stop() {
        server.stop(0);
    }

    List<File> folder(String id) {
        List<File> l = folders.get(id);
        if (l == null) {
            l = new ArrayList<>();
            folders.put(id, l);
        }
        return l;
    }

    int downloadCount(String id) {
        AtomicInteger n = downloads.get(id);
        return n == null ? 0 : n.get();
    }

    @Override
    public void handle(HttpExchange ex) throws IOException {
        try {
            String pkg = ex.getRequestHeaders().getFirst("X-Android-Package");
            if (pkg != null) androidPackages.add(pkg);
            Map<String, String> q = query(ex.getRequestURI().getRawQuery());
            if (!KEY.equals(q.get("key"))) {
                send(ex, 400, "{\"error\":{\"code\":400,\"message\":\"API key not valid. Please pass a valid API key.\","
                        + "\"details\":[{\"reason\":\"API_KEY_INVALID\"}]}}");
                return;
            }
            String path = ex.getRequestURI().getPath();
            String rest = path.substring("/drive/v3/files".length());
            if (rest.isEmpty() || rest.equals("/")) {
                // files.list: q = "'<folder>' in parents and trashed = false"
                String expr = q.get("q");
                String folder = expr.substring(expr.indexOf('\'') + 1, expr.indexOf('\'', expr.indexOf('\'') + 1));
                JSONArray arr = new JSONArray();
                List<File> files = folders.get(folder);
                if (files != null) {
                    for (int i = files.size() - 1; i >= 0; i--) { // 최근 것부터(나중에 넣은 것이 최근)
                        File f = files.get(i);
                        arr.put(new JSONObject().put("id", f.id).put("name", f.name).put("mimeType", f.mime)
                                .put("size", String.valueOf(f.body.length)).put("createdTime", f.created)
                                .put("modifiedTime", f.modified));
                    }
                }
                send(ex, 200, new JSONObject().put("files", arr).toString());
                return;
            }
            String id = rest.substring(1);
            if ("media".equals(q.get("alt"))) {
                AtomicInteger n = downloads.get(id);
                if (n == null) {
                    n = new AtomicInteger();
                    downloads.put(id, n);
                }
                n.incrementAndGet();
                if (failDownloadsWith != 0) {
                    send(ex, failDownloadsWith, "{\"error\":{\"code\":" + failDownloadsWith + "}}");
                    return;
                }
                for (List<File> l : folders.values()) {
                    for (File f : l) {
                        if (f.id.equals(id)) {
                            ex.sendResponseHeaders(200, f.body.length);
                            OutputStream os = ex.getResponseBody();
                            os.write(f.body);
                            os.close();
                            return;
                        }
                    }
                }
                send(ex, 404, "{\"error\":{\"code\":404,\"message\":\"File not found\"}}");
                return;
            }
            // files.get on a folder: only folders that exist are "shared"
            if (folders.containsKey(id)) {
                send(ex, 200, new JSONObject().put("id", id).put("name", "부모님 안내")
                        .put("mimeType", "application/vnd.google-apps.folder").toString());
            } else {
                send(ex, 404, "{\"error\":{\"code\":404,\"message\":\"File not found: " + id + "\"}}");
            }
        } catch (RuntimeException e) {
            send(ex, 500, "{\"error\":{\"code\":500}}");
        }
    }

    private static void send(HttpExchange ex, int code, String body) throws IOException {
        byte[] b = body.getBytes("UTF-8");
        ex.getResponseHeaders().set("Content-Type", "application/json; charset=UTF-8");
        ex.sendResponseHeaders(code, b.length);
        OutputStream os = ex.getResponseBody();
        os.write(b);
        os.close();
    }

    private static Map<String, String> query(String raw) throws IOException {
        Map<String, String> m = new HashMap<>();
        if (raw == null) return m;
        for (String part : raw.split("&")) {
            int eq = part.indexOf('=');
            if (eq < 0) continue;
            m.put(URLDecoder.decode(part.substring(0, eq), "UTF-8"), URLDecoder.decode(part.substring(eq + 1), "UTF-8"));
        }
        return m;
    }
}
