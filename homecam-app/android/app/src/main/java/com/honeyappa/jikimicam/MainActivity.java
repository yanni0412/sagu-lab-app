package com.honeyappa.jikimicam;

import android.app.KeyguardManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 직접 만든 플러그인 등록 (super.onCreate 보다 먼저)
        registerPlugin(JikimiNativePlugin.class);
        super.onCreate(savedInstanceState);
    }

    /** Capacitor 가 처음 실행 때도 이 메서드를 부르므로, 부팅 자동 시작은 여기서 한 번에 처리한다 */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleBootLaunch(intent);
    }

    private void handleBootLaunch(Intent intent) {
        if (intent == null || !intent.getBooleanExtra(AutoStart.EXTRA_FROM_BOOT, false)) return;
        intent.removeExtra(AutoStart.EXTRA_FROM_BOOT);
        SharedPreferences p = AutoStart.prefs(this);
        long at = p.getLong(AutoStart.KEY_LAUNCH_AT, 0);
        p.edit().remove(AutoStart.KEY_LAUNCH_AT).apply();
        // 우리 BootReceiver 가 방금 연 경우만 인정 (다른 앱이 같은 표시를 붙여 열어도 무시)
        if (at == 0 || Math.abs(System.currentTimeMillis() - at) > 2 * 60 * 1000L) return;
        AutoStart.fromBoot = true;
        // 화면을 켜고, '밀어서 잠금 해제' 같은 보안 없는 잠금 화면은 걷어낸다 (PIN 잠금은 그대로)
        if (Build.VERSION.SDK_INT >= 27) {
            setTurnScreenOn(true);
            KeyguardManager km = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
            if (km != null) km.requestDismissKeyguard(this, null);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        }
    }
}
