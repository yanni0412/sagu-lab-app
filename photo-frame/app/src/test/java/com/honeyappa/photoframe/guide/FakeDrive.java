package com.honeyappa.photoframe.guide;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.net.URLDecoder;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * 구글 드라이브 v3 의 아주 작은 흉내(테스트용, 127.0.0.1 에서만).
 * 안드로이드 단위 테스트는 android.jar 기준으로 컴파일되어 com.sun.net.httpserver 를 쓸 수 없어서,
 * ServerSocket 으로 요청 하나에 연결 하나(Connection: close)만 처리하는 최소 HTTP 서버를 씁니다.
 */
final class FakeDrive {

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
    private final ServerSocket server;
    private final Thread acceptor;

    FakeDrive() throws IOException {
        server = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
        acceptor = new Thread(new Runnable() {
            @Override
            public void run() {
                while (!server.isClosed()) {
                    Socket s;
                    try {
                        s = server.accept();
                    } catch (IOException e) {
                        return; // stop() 로 닫힘
                    }
                    try {
                        serve(s);
                    } catch (IOException ignored) {
                        // 클라이언트가 중간에 끊음
                    } finally {
                        try {
                            s.close();
                        } catch (IOException ignored) {
                        }
                    }
                }
            }
        }, "fake-drive");
        acceptor.setDaemon(true);
        acceptor.start();
    }

    String base() {
        return "http://127.0.0.1:" + server.getLocalPort() + "/drive/v3";
    }

    void stop() {
        try {
            server.close();
        } catch (IOException ignored) {
        }
        try {
            acceptor.join(2000);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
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

    /** 요청 한 줄과 헤더만 읽습니다(GET 만 쓰므로 본문은 없음). */
    private static final class Exchange {
        String path;
        String rawQuery;
        final Map<String, String> headers = new HashMap<>();
        OutputStream out;
    }

    private void serve(Socket s) throws IOException {
        s.setSoTimeout(5000);
        InputStream in = new BufferedInputStream(s.getInputStream());
        String requestLine = readLine(in);
        if (requestLine == null || requestLine.isEmpty()) return;
        Exchange ex = new Exchange();
        String[] parts = requestLine.split(" ");
        String target = parts.length > 1 ? parts[1] : "/";
        int qm = target.indexOf('?');
        ex.path = qm < 0 ? target : target.substring(0, qm);
        ex.rawQuery = qm < 0 ? null : target.substring(qm + 1);
        String line;
        while ((line = readLine(in)) != null && !line.isEmpty()) {
            int colon = line.indexOf(':');
            if (colon > 0) ex.headers.put(line.substring(0, colon).trim().toLowerCase(java.util.Locale.ROOT), line.substring(colon + 1).trim());
        }
        ex.out = s.getOutputStream();
        if (!ex.path.startsWith("/drive/v3/files")) {
            send(ex, 404, "{\"error\":{\"code\":404}}");
            return;
        }
        try {
            handle(ex);
        } catch (SocketException ignored) {
            // 클라이언트가 먼저 끊음
        }
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') b.write(c);
        }
        if (c == -1 && b.size() == 0) return null;
        return b.toString("ISO-8859-1");
    }

    private void handle(Exchange ex) throws IOException {
        try {
            String pkg = ex.headers.get("x-android-package");
            if (pkg != null) androidPackages.add(pkg);
            Map<String, String> q = query(ex.rawQuery);
            if (!KEY.equals(q.get("key"))) {
                send(ex, 400, "{\"error\":{\"code\":400,\"message\":\"API key not valid. Please pass a valid API key.\","
                        + "\"details\":[{\"reason\":\"API_KEY_INVALID\"}]}}");
                return;
            }
            String rest = ex.path.substring("/drive/v3/files".length());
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
                            respond(ex, 200, "application/octet-stream", f.body);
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
        } catch (RuntimeException | JSONException e) {
            // android.jar 의 JSONException 은 검사 예외라서 함께 잡습니다(실제 실행은 org.json 라이브러리).
            send(ex, 500, "{\"error\":{\"code\":500}}");
        }
    }

    private static void send(Exchange ex, int code, String body) throws IOException {
        respond(ex, code, "application/json; charset=UTF-8", body.getBytes("UTF-8"));
    }

    private static void respond(Exchange ex, int code, String type, byte[] body) throws IOException {
        String head = "HTTP/1.1 " + code + " X\r\n"
                + "Content-Type: " + type + "\r\n"
                + "Content-Length: " + body.length + "\r\n"
                + "Connection: close\r\n\r\n";
        OutputStream os = ex.out;
        os.write(head.getBytes("ISO-8859-1"));
        os.write(body);
        os.flush();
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
