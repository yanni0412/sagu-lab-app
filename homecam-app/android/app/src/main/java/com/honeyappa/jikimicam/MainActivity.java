package com.honeyappa.jikimicam;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 직접 만든 플러그인 등록 (super.onCreate 보다 먼저)
        registerPlugin(JikimiNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
