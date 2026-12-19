package com.honeyappa.photoframe;

import android.app.AlarmManager;
import android.app.Application;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

/**
 * 앱 전체 초기화.
 * 액자는 며칠씩 켜 두는 앱이라, 혹시 오류로 꺼지면 몇 초 뒤 스스로 다시 켜지게 합니다.
 * (1분 안에 또 꺼지면 무한 반복을 막기 위해 다시 켜지 않습니다.)
 */
public class FrameApp extends Application {

    private static final long RESTART_DELAY_MS = 3000;
    private static final long CRASH_LOOP_WINDOW_MS = 60_000;

    @Override
    public void onCreate() {
        super.onCreate();
        Prefs.ensureDefaults(this);
        installCrashRestart();
    }

    private void installCrashRestart() {
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() {
            @Override
            public void uncaughtException(Thread t, Throwable e) {
                try {
                    scheduleRestartIfNotLooping();
                } catch (Throwable ignored) {
                    // 복구 시도 중 오류는 무시하고 원래 처리로 넘깁니다.
                }
                if (previous != null) {
                    previous.uncaughtException(t, e);
                } else {
                    android.os.Process.killProcess(android.os.Process.myPid());
                    System.exit(10);
                }
            }
        });
    }

    private void scheduleRestartIfNotLooping() {
        SharedPreferences sp = new Prefs(this).raw();
        long now = System.currentTimeMillis();
        long last = sp.getLong(Prefs.KEY_LAST_CRASH_AT, 0L);
        sp.edit().putLong(Prefs.KEY_LAST_CRASH_AT, now).commit(); // 곧 프로세스가 끝나므로 즉시 저장
        if (now - last < CRASH_LOOP_WINDOW_MS) return;

        Intent intent = FrameActivity.launchIntent(this);
        PendingIntent pi = PendingIntent.getActivity(this, 7, intent,
                PendingIntent.FLAG_CANCEL_CURRENT | immutableFlag());
        AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.set(AlarmManager.RTC, now + RESTART_DELAY_MS, pi);
    }

    static int immutableFlag() {
        return Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
    }
}
