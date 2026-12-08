package com.honeyappa.sorimemo;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 폰에 설치된 TTS 엔진으로 문장을 WAV 파일로 합성하고(synthesizeToFile),
 * 단어 위치 이벤트(onRangeStart)를 모아 웹 화면에 돌려주는 플러그인.
 * 내보내기(다운로드 폴더 저장, 공유)와 화면 켜두기도 여기서 처리한다.
 */
@CapacitorPlugin(name = "NativeTts")
public class NativeTtsPlugin extends Plugin {

    private static final int INIT_PENDING = -999;

    private TextToSpeech tts;
    private volatile int initStatus = INIT_PENDING;
    private String enginePkg = "";
    private final List<PluginCall> initWaiters = new ArrayList<>();
    private final Map<String, Job> jobs = new ConcurrentHashMap<>();

    private static class Job {
        final PluginCall call;
        final File file;
        final List<int[]> ranges = new ArrayList<>();
        volatile int sampleRate = 0;

        Job(PluginCall call, File file) {
            this.call = call;
            this.file = file;
        }
    }

    @Override
    public void load() {
        startEngine("");
        // 뒤로 가기: 웹 화면(window.__soriBack)이 처리하면 앱을 닫지 않는다
        getActivity().getOnBackPressedDispatcher().addCallback(getActivity(), new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                if (wv == null) {
                    passBack(this);
                    return;
                }
                wv.evaluateJavascript(
                    "(window.__soriBack && window.__soriBack()) ? 'y' : 'n'",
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

    @Override
    protected void handleOnDestroy() {
        failAllJobs("앱이 종료되었습니다");
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {
            }
        }
        super.handleOnDestroy();
    }

    // ---------- 엔진 시작 ----------

    private synchronized void startEngine(String pkg) {
        failAllJobs("TTS 엔진이 바뀌었습니다");
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {
            }
        }
        initStatus = INIT_PENDING;
        enginePkg = pkg == null ? "" : pkg;
        TextToSpeech.OnInitListener l = this::onInitDone;
        tts = enginePkg.isEmpty()
            ? new TextToSpeech(getContext(), l)
            : new TextToSpeech(getContext(), l, enginePkg);
        tts.setOnUtteranceProgressListener(listener);
    }

    private void onInitDone(int status) {
        List<PluginCall> waiters;
        synchronized (this) {
            initStatus = status;
            waiters = new ArrayList<>(initWaiters);
            initWaiters.clear();
        }
        for (PluginCall c : waiters) {
            answerInit(c);
        }
    }

    private void answerInit(PluginCall call) {
        if (initStatus != TextToSpeech.SUCCESS || tts == null) {
            call.reject("TTS 엔진을 시작하지 못했습니다. 폰 설정에서 TTS 엔진을 확인해 주세요.", "INIT_FAILED");
            return;
        }
        JSObject ret = new JSObject();
        String def = "";
        try {
            def = tts.getDefaultEngine();
        } catch (Exception ignored) {
        }
        ret.put("defaultEngine", def == null ? "" : def);
        ret.put("engine", enginePkg.isEmpty() ? (def == null ? "" : def) : enginePkg);
        JSArray engines = new JSArray();
        try {
            for (TextToSpeech.EngineInfo e : tts.getEngines()) {
                JSObject o = new JSObject();
                o.put("name", e.name);
                o.put("label", e.label);
                engines.put(o);
            }
        } catch (Exception ignored) {
        }
        ret.put("engines", engines);
        ret.put("maxInput", TextToSpeech.getMaxSpeechInputLength());
        call.resolve(ret);
    }

    @PluginMethod
    public void init(PluginCall call) {
        String engine = call.getString("engine", null);
        if (engine != null && !engine.equals(enginePkg)) {
            startEngine(engine);
        }
        synchronized (this) {
            if (initStatus == INIT_PENDING) {
                initWaiters.add(call);
                return;
            }
        }
        answerInit(call);
    }

    private boolean ready(PluginCall call) {
        if (tts == null || initStatus != TextToSpeech.SUCCESS) {
            call.reject("TTS 엔진이 아직 준비되지 않았습니다", "NOT_READY");
            return false;
        }
        return true;
    }

    // ---------- 목소리 목록 ----------

    @PluginMethod
    public void getVoices(PluginCall call) {
        if (!ready(call)) return;
        JSArray arr = new JSArray();
        Set<Voice> vs = null;
        try {
            vs = tts.getVoices();
        } catch (Exception ignored) {
        }
        if (vs != null) {
            for (Voice v : vs) {
                JSObject o = new JSObject();
                o.put("name", v.getName());
                o.put("lang", v.getLocale().toLanguageTag());
                o.put("quality", v.getQuality());
                o.put("network", v.isNetworkConnectionRequired());
                Set<String> f = v.getFeatures();
                o.put("notInstalled", f != null && f.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED));
                arr.put(o);
            }
        }
        JSObject avail = new JSObject();
        for (String tag : new String[] { "en-US", "ja-JP", "ko-KR" }) {
            int r;
            try {
                r = tts.isLanguageAvailable(Locale.forLanguageTag(tag));
            } catch (Exception e) {
                r = TextToSpeech.LANG_NOT_SUPPORTED;
            }
            avail.put(tag, r);
        }
        JSObject ret = new JSObject();
        ret.put("voices", arr);
        ret.put("available", avail);
        call.resolve(ret);
    }

    // ---------- 합성 ----------

    @PluginMethod
    public void synthesize(PluginCall call) {
        if (!ready(call)) return;
        String text = call.getString("text", "");
        String lang = call.getString("lang", "en-US");
        String voiceName = call.getString("voice", "");
        Float rate = call.getFloat("rate", 1.0f);
        Float pitch = call.getFloat("pitch", 1.0f);
        if (text == null || text.trim().isEmpty()) {
            call.reject("빈 문장입니다", "EMPTY");
            return;
        }
        if (text.length() > TextToSpeech.getMaxSpeechInputLength()) {
            call.reject("문장이 너무 깁니다", "TOO_LONG");
            return;
        }

        boolean voiceSet = false;
        if (voiceName != null && !voiceName.isEmpty()) {
            try {
                Set<Voice> vs = tts.getVoices();
                if (vs != null) {
                    for (Voice v : vs) {
                        if (v.getName().equals(voiceName)) {
                            voiceSet = tts.setVoice(v) == TextToSpeech.SUCCESS;
                            break;
                        }
                    }
                }
            } catch (Exception ignored) {
            }
        }
        if (!voiceSet) {
            int r = tts.setLanguage(Locale.forLanguageTag(lang));
            if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) {
                call.reject("이 언어(" + lang + ")의 음성 데이터가 폰에 없습니다", "LANG_MISSING");
                return;
            }
        }
        tts.setSpeechRate(rate == null ? 1.0f : rate);
        tts.setPitch(pitch == null ? 1.0f : pitch);

        File dir = new File(getContext().getCacheDir(), "tts");
        if (!dir.exists() && !dir.mkdirs()) {
            call.reject("임시 폴더를 만들 수 없습니다", "IO");
            return;
        }
        String id = "u" + System.nanoTime();
        File out = new File(dir, id + ".wav");
        jobs.put(id, new Job(call, out));
        Bundle params = new Bundle();
        params.putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, id);
        int r = tts.synthesizeToFile(text, params, out, id);
        if (r != TextToSpeech.SUCCESS) {
            jobs.remove(id);
            call.reject("음성 합성을 시작하지 못했습니다", "SYNTH_FAILED");
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        try {
            if (tts != null) tts.stop();
        } catch (Exception ignored) {
        }
        failAllJobs("중지했습니다");
        call.resolve();
    }

    private final UtteranceProgressListener listener = new UtteranceProgressListener() {
        @Override
        public void onStart(String id) {
        }

        @Override
        public void onBeginSynthesis(String id, int sampleRateInHz, int audioFormat, int channelCount) {
            Job j = jobs.get(id);
            if (j != null) j.sampleRate = sampleRateInHz;
        }

        @Override
        public void onRangeStart(String id, int start, int end, int frame) {
            Job j = jobs.get(id);
            if (j != null) {
                synchronized (j) {
                    j.ranges.add(new int[] { start, end, frame });
                }
            }
        }

        @Override
        public void onDone(String id) {
            finish(id, null);
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onError(String id) {
            finish(id, "ERROR");
        }

        @Override
        public void onError(String id, int errorCode) {
            finish(id, "ERROR_" + errorCode);
        }

        @Override
        public void onStop(String id, boolean interrupted) {
            finish(id, "STOPPED");
        }
    };

    private void finish(String id, String err) {
        Job j = jobs.remove(id);
        if (j == null) return;
        if (err != null) {
            //noinspection ResultOfMethodCallIgnored
            j.file.delete();
            j.call.reject("음성 합성 실패 (" + err + ")", "SYNTH_ERROR");
            return;
        }
        try {
            byte[] bytes = readAll(j.file);
            JSObject ret = new JSObject();
            ret.put("wav", Base64.encodeToString(bytes, Base64.NO_WRAP));
            ret.put("sampleRate", j.sampleRate);
            JSArray rs = new JSArray();
            synchronized (j) {
                for (int[] r : j.ranges) {
                    JSArray a = new JSArray();
                    a.put(r[0]);
                    a.put(r[1]);
                    a.put(r[2]);
                    rs.put(a);
                }
            }
            ret.put("ranges", rs);
            //noinspection ResultOfMethodCallIgnored
            j.file.delete();
            j.call.resolve(ret);
        } catch (Exception e) {
            j.call.reject("음성 파일을 읽지 못했습니다: " + e.getMessage(), "READ_ERROR");
        }
    }

    private void failAllJobs(String why) {
        for (String id : new ArrayList<>(jobs.keySet())) {
            Job j = jobs.remove(id);
            if (j != null) {
                //noinspection ResultOfMethodCallIgnored
                j.file.delete();
                j.call.reject(why, "CANCELLED");
            }
        }
    }

    // ---------- 내보내기 ----------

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

    /** 웹에서 base64 조각으로 보낸 파일을 임시 폴더에 이어 쓴다. */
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

    /** 임시 폴더의 파일을 '다운로드/SoriAmgi' 폴더로 복사한다. */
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
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/SoriAmgi");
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
                ret.put("location", "다운로드/SoriAmgi/" + name);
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
        }
        call.resolve(ret);
    }

    /** 임시 폴더의 파일(들)을 다른 앱(카톡, 드라이브 등)으로 공유한다. */
    @PluginMethod
    public void share(PluginCall call) {
        JSArray names = call.getArray("names");
        String mime = call.getString("mime", "*/*");
        ArrayList<Uri> uris = new ArrayList<>();
        try {
            String authority = getContext().getPackageName() + ".fileprovider";
            for (int i = 0; names != null && i < names.length(); i++) {
                File f = new File(exportDir(), safeName(names.getString(i)));
                if (!f.exists()) continue;
                uris.add(FileProvider.getUriForFile(getContext(), authority, f));
            }
        } catch (Exception e) {
            call.reject("공유 준비 실패: " + e.getMessage(), "SHARE_FAILED");
            return;
        }
        if (uris.isEmpty()) {
            call.reject("공유할 파일이 없습니다", "NO_FILE");
            return;
        }
        Intent send;
        if (uris.size() == 1) {
            send = new Intent(Intent.ACTION_SEND);
            send.putExtra(Intent.EXTRA_STREAM, uris.get(0));
            send.setType(mime);
        } else {
            send = new Intent(Intent.ACTION_SEND_MULTIPLE);
            send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
            send.setType("*/*");
        }
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            getActivity().startActivity(Intent.createChooser(send, "공유하기"));
        } catch (Exception e) {
            call.reject("공유할 앱을 열 수 없습니다", "SHARE_FAILED");
            return;
        }
        call.resolve();
    }

    // ---------- 기타 ----------

    @PluginMethod
    public void keepAwake(PluginCall call) {
        Boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            if (on != null && on) {
                getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } else {
                getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }
        });
        call.resolve();
    }

    /** TTS 설정 화면 또는 음성 데이터 설치 화면을 연다. */
    @PluginMethod
    public void openTtsSettings(PluginCall call) {
        Boolean install = call.getBoolean("install", false);
        Intent i;
        if (install != null && install) {
            i = new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA);
            if (!enginePkg.isEmpty()) i.setPackage(enginePkg);
        } else {
            i = new Intent("com.android.settings.TTS_SETTINGS");
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getActivity().startActivity(i);
        } catch (Exception e) {
            try {
                Intent s = new Intent(android.provider.Settings.ACTION_SETTINGS);
                s.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(s);
            } catch (Exception e2) {
                call.reject("설정 화면을 열 수 없습니다", "NO_SETTINGS");
                return;
            }
        }
        call.resolve();
    }

    private static byte[] readAll(File f) throws IOException {
        try (InputStream is = new FileInputStream(f); ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            copy(is, bos);
            return bos.toByteArray();
        }
    }

    private static void copy(InputStream is, OutputStream os) throws IOException {
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = is.read(buf)) > 0) os.write(buf, 0, n);
    }
}
