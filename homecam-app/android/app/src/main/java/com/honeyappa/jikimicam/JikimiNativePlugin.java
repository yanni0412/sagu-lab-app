package com.honeyappa.jikimicam;

import android.annotation.SuppressLint;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * 웹 화면만으로는 안 되는 몇 가지:
 *  - 화면 켜두기 (카메라 폰이 잠들면 영상이 멈춘다)
 *  - 화면 밝기 낮추기 (화면 가리기 때 발열·배터리 보호)
 *  - 받은 영상/사진을 '다운로드/JikimiCam' 폴더에 저장
 *  - 뒤로 가기를 웹 화면이 먼저 처리
 *  - 재부팅 후 자동 시작 (켜기/끄기, 필요한 권한 상태, 설정 화면 열기)
 *  - 이 폰이 실제로 쓰는 WebView 앱과 버전 확인, 그 앱의 Play 스토어 화면 열기
 */
@CapacitorPlugin(name = "JikimiNative")
public class JikimiNativePlugin extends Plugin {

    @Override
    public void load() {
        getActivity().getOnBackPressedDispatcher().addCallback(getActivity(), new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                if (wv == null) {
                    passBack(this);
                    return;
                }
                wv.evaluateJavascript(
                    "(window.__jikimiBack && window.__jikimiBack()) ? 'y' : 'n'",
                    value -> {
                        if (value == null || !value.contains("y")) passBack(this);
                    }
                );
            }
        });
    }

    private void passBack(OnBackPressedCallback cb) {
        cb.setEnabled(false);
        getActivity().getOnBackPressedDispatcher().onBackPressed();
        cb.setEnabled(true);
    }

    @PluginMethod
    public void keepAwake(PluginCall call) {
        Boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            if (on != null && on) {
                getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } else {
                getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }
            call.resolve();
        });
    }

    /** value: 0.0~1.0 (이 앱 화면에만 적용), 음수면 시스템 밝기로 되돌림 */
    @PluginMethod
    public void brightness(PluginCall call) {
        Double v = call.getDouble("value", -1.0);
        getActivity().runOnUiThread(() -> {
            WindowManager.LayoutParams lp = getActivity().getWindow().getAttributes();
            if (v == null || v < 0) {
                lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
            } else {
                lp.screenBrightness = (float) Math.max(0.01, Math.min(1.0, v));
            }
            getActivity().getWindow().setAttributes(lp);
            call.resolve();
        });
    }

    // ---------- 재부팅 후 자동 시작 ----------

    private JSObject autoStatus() {
        SharedPreferences p = AutoStart.prefs(getContext());
        JSObject r = new JSObject();
        r.put("armed", p.getBoolean(AutoStart.KEY_ARMED, false));
        r.put("sdk", Build.VERSION.SDK_INT);
        r.put("overlayNeeded", Build.VERSION.SDK_INT >= 29);
        r.put("overlayGranted", Settings.canDrawOverlays(getContext()));
        PowerManager pm = (PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
        r.put("batteryIgnored", pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName()));
        return r;
    }

    /** armed=true: 지금 지켜보는 중이니, 폰이 다시 켜지면 앱을 연다 */
    @PluginMethod
    public void setAutoStart(PluginCall call) {
        boolean armed = Boolean.TRUE.equals(call.getBoolean("armed", false));
        AutoStart.prefs(getContext()).edit().putBoolean(AutoStart.KEY_ARMED, armed).apply();
        call.resolve(autoStatus());
    }

    @PluginMethod
    public void autoStartStatus(PluginCall call) {
        call.resolve(autoStatus());
    }

    /** 이번 실행이 재부팅 자동 시작인지, 지난 재부팅 때 권한 때문에 막혔는지 (한 번 읽으면 지워짐) */
    @PluginMethod
    public void launchInfo(PluginCall call) {
        SharedPreferences p = AutoStart.prefs(getContext());
        JSObject r = new JSObject();
        r.put("fromBoot", AutoStart.fromBoot);
        AutoStart.fromBoot = false;
        long blocked = p.getLong(AutoStart.KEY_BLOCKED_AT, 0);
        r.put("blockedOnBoot", blocked > 0);
        if (blocked > 0) p.edit().remove(AutoStart.KEY_BLOCKED_AT).apply();
        call.resolve(r);
    }

    private void openSettings(Intent primary) {
        primary.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getActivity().startActivity(primary);
        } catch (Exception e) {
            Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
            details.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                getActivity().startActivity(details);
            } catch (Exception ignored) {
                // 설정 화면을 열 수 없는 기기
            }
        }
    }

    /** '다른 앱 위에 표시' 권한 화면 (안드로이드 10 이상에서 재부팅 후 화면을 열려면 필요) */
    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        openSettings(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName())));
        call.resolve();
    }

    /** 배터리 최적화 예외 목록 (일부 제조사는 최적화된 앱에 부팅 신호를 안 보냄) */
    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        openSettings(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
        call.resolve();
    }

    // ---------- WebView ----------

    /** Play 스토어로 열어 줄 수 있는 진짜 WebView 앱 (그 밖의 이름은 열지 않음) */
    private static final Set<String> WEBVIEW_PACKAGES = new HashSet<>(
        Arrays.asList(
            "com.android.chrome",
            "com.chrome.beta",
            "com.chrome.dev",
            "com.chrome.canary",
            "com.google.android.webview",
            "com.google.android.webview.beta",
            "com.google.android.webview.dev",
            "com.google.android.webview.canary"
        )
    );

    /** 안드로이드 7~9 는 Chrome 앱이, 10 이상은 Android System WebView 앱이 WebView 를 맡는다 */
    @SuppressLint("WebViewApiAvailability")
    private PackageInfo currentWebView() {
        if (Build.VERSION.SDK_INT >= 26) return WebView.getCurrentWebViewPackage();
        return null;
    }

    @PluginMethod
    public void webViewInfo(PluginCall call) {
        JSObject r = new JSObject();
        r.put("sdk", Build.VERSION.SDK_INT);
        r.put("release", Build.VERSION.RELEASE);
        r.put("securityPatch", Build.VERSION.SECURITY_PATCH);
        PackageInfo pi = currentWebView();
        if (pi != null) {
            r.put("packageName", pi.packageName);
            r.put("versionName", pi.versionName);
        }
        call.resolve(r);
    }

    @PluginMethod
    public void openWebViewStore(PluginCall call) {
        PackageInfo pi = currentWebView();
        String pkg = pi != null ? pi.packageName : null;
        if (pkg == null || !WEBVIEW_PACKAGES.contains(pkg)) {
            pkg = Build.VERSION.SDK_INT >= 29 ? "com.google.android.webview" : "com.android.chrome";
        }
        Intent market = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg));
        market.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getActivity().startActivity(market);
        } catch (Exception e) {
            Intent web = new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + pkg));
            web.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                getActivity().startActivity(web);
            } catch (Exception ignored) {
                // Play 스토어도 브라우저도 없는 기기
            }
        }
        call.resolve();
    }

    // ---------- 파일 저장 ----------

    private File exportDir() {
        File dir = new File(getContext().getCacheDir(), "export");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        return dir;
    }

    private static String safeName(String name) {
        if (name == null || name.trim().isEmpty()) return "file.bin";
        String n = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        if (n.startsWith(".")) n = "_" + n;
        if (n.length() > 120) n = n.substring(n.length() - 120);
        return n;
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
    }

    /** 웹에서 base64 조각으로 보낸 파일을 앱 전용 임시 폴더에 이어 쓴다 */
    @PluginMethod
    public void writeChunk(PluginCall call) {
        String name = safeName(call.getString("name"));
        String data = call.getString("data", "");
        Boolean append = call.getBoolean("append", false);
        File f = new File(exportDir(), name);
        try (FileOutputStream fos = new FileOutputStream(f, append != null && append)) {
            fos.write(Base64.decode(data, Base64.DEFAULT));
        } catch (Exception e) {
            call.reject("파일 쓰기 실패: " + e.getMessage(), "IO");
            return;
        }
        JSObject r = new JSObject();
        r.put("size", f.length());
        call.resolve(r);
    }

    /** 임시 파일을 '다운로드/JikimiCam' 으로 옮기고 임시 파일은 지운다 */
    @PluginMethod
    public void saveToDownloads(PluginCall call) {
        String name = safeName(call.getString("name"));
        String mime = call.getString("mime", "application/octet-stream");
        File src = new File(exportDir(), name);
        if (!src.exists()) {
            call.reject("저장할 파일이 없습니다", "NO_FILE");
            return;
        }
        JSObject ret = new JSObject();
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver cr = getContext().getContentResolver();
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/JikimiCam");
                v.put(MediaStore.MediaColumns.IS_PENDING, 1);
                Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) throw new IOException("MediaStore insert 실패");
                try (OutputStream os = cr.openOutputStream(uri); InputStream is = new FileInputStream(src)) {
                    if (os == null) throw new IOException("출력 스트림 없음");
                    copy(is, os);
                }
                v.clear();
                v.put(MediaStore.MediaColumns.IS_PENDING, 0);
                cr.update(uri, v, null, null);
                ret.put("location", "다운로드/JikimiCam/" + name);
            } else {
                File dir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) throw new IOException("저장소를 찾을 수 없습니다");
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
                File dst = new File(dir, name);
                try (InputStream is = new FileInputStream(src); OutputStream os = new FileOutputStream(dst)) {
                    copy(is, os);
                }
                ret.put("location", dst.getAbsolutePath());
            }
        } catch (Exception e) {
            call.reject("저장 실패: " + e.getMessage(), "SAVE_FAILED");
            return;
        } finally {
            //noinspection ResultOfMethodCallIgnored
            src.delete();
        }
        call.resolve(ret);
    }
}
