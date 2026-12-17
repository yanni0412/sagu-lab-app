package com.honeyappa.jikimicam;

import android.content.Context;
import android.content.SharedPreferences;

/** 재부팅 후 자동 시작에 쓰는 값들 (네이티브 쪽 작은 저장소) */
final class AutoStart {
    static final String PREFS = "jikimi_autostart";
    /** 카메라가 지켜보는 중이고 '자동 시작'이 켜져 있으면 true (웹 화면이 알려 줌) */
    static final String KEY_ARMED = "armed";
    /** BootReceiver 가 앱을 연 시각: MainActivity 가 '진짜 부팅으로 열렸는지' 확인하는 데 씀 */
    static final String KEY_LAUNCH_AT = "bootLaunchAt";
    /** 권한이 없어 자동 시작을 못 한 시각: 다음에 앱을 열면 안내 */
    static final String KEY_BLOCKED_AT = "blockedAt";
    static final String EXTRA_FROM_BOOT = "jikimi.fromBoot";

    /** 이번 실행이 재부팅 자동 시작인지 (웹 화면이 한 번 읽어 가면 false) */
    static volatile boolean fromBoot = false;

    private AutoStart() {}

    static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
