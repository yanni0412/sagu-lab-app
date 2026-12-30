package com.honeyappa.photoframe;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.os.Build;

import com.honeyappa.photoframe.guide.DriveClient;
import com.honeyappa.photoframe.guide.GuideException;
import com.honeyappa.photoframe.guide.GuideStore;
import com.honeyappa.photoframe.guide.GuideSyncer;

import java.io.File;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

/** 안드로이드 쪽에서 드라이브 동기화를 부르는 창구. 한 번에 하나만 돌도록 막습니다. */
@SuppressWarnings("deprecation") // NetworkInfo, GET_SIGNATURES: 오래된 기기(API 21~27)용
final class GuideSync {

    private static final AtomicBoolean RUNNING = new AtomicBoolean(false);

    private GuideSync() {
    }

    static GuideStore store(Context c) {
        return new GuideStore(new File(c.getApplicationContext().getFilesDir(), "guides"));
    }

    static DriveClient client(Context c, String apiKey) {
        return new DriveClient(DriveClient.DEFAULT_BASE, apiKey, c.getPackageName(), signatureSha1(c));
    }

    /**
     * 백그라운드 스레드에서 부르세요(인터넷 사용). 이미 다른 확인이 진행 중이면 null.
     */
    static GuideSyncer.Result runBlocking(Context context) {
        Context c = context.getApplicationContext();
        Prefs prefs = new Prefs(c);
        if (!prefs.guideReady()) return null;
        if (!RUNNING.compareAndSet(false, true)) return null;
        try {
            GuideSyncer.Result r;
            if (!networkAvailable(c)) {
                r = new GuideSyncer.Result();
                r.error = c.getString(R.string.guide_err_offline);
            } else {
                GuideSyncer syncer = new GuideSyncer(client(c, prefs.guideApiKey()), store(c), Build.VERSION.SDK_INT);
                r = syncer.run(prefs.guideFolderId(), System.currentTimeMillis());
            }
            prefs.setGuideCheckResult(System.currentTimeMillis(), r.error);
            return r;
        } finally {
            RUNNING.set(false);
        }
    }

    /** 설정 화면의 "연결 확인": 폴더 이름을 읽어 봅니다. 백그라운드 스레드에서 부르세요. */
    static String testConnection(Context context) throws GuideException {
        Context c = context.getApplicationContext();
        Prefs prefs = new Prefs(c);
        String folder = prefs.guideFolderId();
        if (folder == null) throw new GuideException(c.getString(R.string.guide_err_no_folder), false);
        if (prefs.guideApiKey().isEmpty()) throw new GuideException(c.getString(R.string.guide_err_no_key), false);
        if (!networkAvailable(c)) throw new GuideException(c.getString(R.string.guide_err_offline), false);
        return client(c, prefs.guideApiKey()).folderName(folder);
    }

    static boolean networkAvailable(Context c) {
        ConnectivityManager cm = (ConnectivityManager) c.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return true;
        NetworkInfo ni = cm.getActiveNetworkInfo();
        return ni != null && ni.isConnected();
    }

    /** 앱 서명 인증서의 SHA-1(16진수). API 키를 "Android 앱"으로 제한할 때 구글 콘솔에 넣는 값. */
    static String signatureSha1(Context c) {
        try {
            PackageManager pm = c.getPackageManager();
            Signature[] sigs;
            if (Build.VERSION.SDK_INT >= 28) {
                PackageInfo pi = pm.getPackageInfo(c.getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES);
                sigs = pi.signingInfo == null ? null : pi.signingInfo.getApkContentsSigners();
            } else {
                PackageInfo pi = pm.getPackageInfo(c.getPackageName(), PackageManager.GET_SIGNATURES);
                sigs = pi.signatures;
            }
            if (sigs == null || sigs.length == 0) return null;
            byte[] d = MessageDigest.getInstance("SHA-1").digest(sigs[0].toByteArray());
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format(Locale.US, "%02X", b));
            return sb.toString();
        } catch (PackageManager.NameNotFoundException | NoSuchAlgorithmException | RuntimeException e) {
            return null;
        }
    }

    /** "AB:CD:…" 처럼 콜론을 넣어 사람이 읽기 쉽게. */
    static String prettySha1(String hex) {
        if (hex == null) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < hex.length(); i += 2) {
            if (i > 0) sb.append(':');
            sb.append(hex, i, Math.min(i + 2, hex.length()));
        }
        return sb.toString();
    }
}
