package com.honeyappa.photoframe;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 태블릿이 켜지면 액자를 자동으로 띄웁니다(설정에서 끌 수 있음). */
public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        if (!new Prefs(context).startOnBoot()) return;
        FrameActivity.launch(context);
    }
}
