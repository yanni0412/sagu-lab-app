package com.honeyappa.jikimicam;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;

/**
 * 폰이 다시 켜지면(재부팅, 정전 뒤 다시 켜짐) 카메라 화면을 다시 연다.
 *
 * 안드로이드 규칙:
 *  - 화면 잠금(PIN/패턴)이 있으면 안드로이드는 잠금을 풀기 전까지 BOOT_COMPLETED 를 보내지 않는다.
 *  - 안드로이드 10 이상은 '다른 앱 위에 표시' 권한이 있어야 뒤에서 화면을 열 수 있다.
 */
public class BootReceiver extends BroadcastReceiver {

    /** 보호되지 않은 QUICKBOOT 신호는 다른 앱도 보낼 수 있어서, 실제로 켜진 지 10분 안일 때만 믿는다 */
    private static final long QUICKBOOT_WINDOW_MS = 10 * 60 * 1000L;
    /** 부팅 직후 카메라·네트워크가 준비될 틈 */
    private static final long LAUNCH_DELAY_MS = 4000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent != null ? intent.getAction() : null;
        if (action == null) return;
        boolean realBoot = Intent.ACTION_BOOT_COMPLETED.equals(action);
        boolean quickBoot = action.endsWith(".QUICKBOOT_POWERON");
        if (!realBoot && !quickBoot) return;
        if (quickBoot && SystemClock.elapsedRealtime() > QUICKBOOT_WINDOW_MS) return;

        final Context app = context.getApplicationContext();
        SharedPreferences p = AutoStart.prefs(app);
        if (!p.getBoolean(AutoStart.KEY_ARMED, false)) return;

        if (Build.VERSION.SDK_INT >= 29 && !Settings.canDrawOverlays(app)) {
            p.edit().putLong(AutoStart.KEY_BLOCKED_AT, System.currentTimeMillis()).apply();
            return;
        }

        final PendingResult pending = goAsync();
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            try {
                AutoStart.prefs(app).edit().putLong(AutoStart.KEY_LAUNCH_AT, System.currentTimeMillis()).commit();
                Intent i = new Intent(app, MainActivity.class);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                i.putExtra(AutoStart.EXTRA_FROM_BOOT, true);
                app.startActivity(i);
            } catch (Exception e) {
                AutoStart.prefs(app).edit().putLong(AutoStart.KEY_BLOCKED_AT, System.currentTimeMillis()).apply();
            } finally {
                pending.finish();
            }
        }, LAUNCH_DELAY_MS);
    }
}
