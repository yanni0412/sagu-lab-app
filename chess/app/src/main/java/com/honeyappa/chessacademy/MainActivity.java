package com.honeyappa.chessacademy;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/** Shows the game (assets/index.html) in a WebView and gives it Bluetooth. */
@SuppressLint("MissingPermission") // every Bluetooth path goes through withBluetooth()
public class MainActivity extends Activity {
    private static final int REQ_PERMISSION = 1;
    private static final int REQ_ENABLE = 2;
    private static final int REQ_DISCOVERABLE = 3;

    private WebView web;
    private BluetoothAdapter adapter;
    private BluetoothLink link;
    private Runnable pending;
    private boolean receiverRegistered;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        web.setBackgroundColor(0xFF14161F);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true; // the bundled page never navigates; nothing else may reach the bridge
            }
        });
        web.addJavascriptInterface(new Bridge(), "AndroidBT");

        // Keep the page clear of the status and navigation bars (edge-to-edge on new Android).
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF14161F);
        root.addView(web);
        root.setOnApplyWindowInsetsListener((View v, WindowInsets insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            }
            return insets;
        });
        setContentView(root);

        BluetoothManager manager = (BluetoothManager) getSystemService(BLUETOOTH_SERVICE);
        adapter = manager == null ? null : manager.getAdapter();
        if (adapter != null) link = new BluetoothLink(adapter, this::toPage);

        web.loadUrl("file:///android_asset/index.html");
    }

    private void toPage(String type, String data) {
        runOnUiThread(() -> web.evaluateJavascript(
                "window.onBT && onBT(" + JSONObject.quote(type) + "," + JSONObject.quote(data) + ")", null));
    }

    private final class Bridge {
        @JavascriptInterface
        public void host() {
            runOnUiThread(() -> withBluetooth(MainActivity.this::makeDiscoverable));
        }

        @JavascriptInterface
        public void scan() {
            runOnUiThread(() -> withBluetooth(MainActivity.this::startScan));
        }

        @JavascriptInterface
        public void connect(String address) {
            runOnUiThread(() -> withBluetooth(() -> {
                stopScan(); // otherwise "search finished" would overwrite the connecting message
                link.connect(address);
            }));
        }

        @JavascriptInterface
        public void send(String line) {
            if (link != null) link.send(line);
        }

        @JavascriptInterface
        public void close() {
            runOnUiThread(() -> {
                pending = null;
                stopScan();
                if (link != null) link.close();
            });
        }
    }

    /** Runs the action once permissions are granted and Bluetooth is on. */
    private void withBluetooth(Runnable action) {
        if (adapter == null) {
            toPage("error", "이 기기는 블루투스를 지원하지 않아요.");
            return;
        }
        pending = action;
        List<String> needed = new ArrayList<>();
        String[] wanted = Build.VERSION.SDK_INT >= 31
                ? new String[]{Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT,
                               Manifest.permission.BLUETOOTH_ADVERTISE}
                : new String[]{Manifest.permission.ACCESS_FINE_LOCATION};
        for (String p : wanted) {
            if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) needed.add(p);
        }
        if (!needed.isEmpty()) {
            requestPermissions(needed.toArray(new String[0]), REQ_PERMISSION);
        } else if (!adapter.isEnabled()) {
            startActivityForResult(new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), REQ_ENABLE);
        } else {
            pending = null;
            action.run();
        }
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        if (request != REQ_PERMISSION || pending == null) return;
        boolean ok = results.length > 0;
        for (int r : results) ok &= r == PackageManager.PERMISSION_GRANTED;
        if (ok) {
            withBluetooth(pending);
        } else {
            pending = null;
            toPage("error", "권한이 필요해요. 설정 → 앱 → 체스 아카데미 → 권한에서 허용해 주세요.");
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == REQ_ENABLE && pending != null) {
            if (result == RESULT_OK) {
                withBluetooth(pending);
            } else {
                pending = null;
                toPage("error", "블루투스를 켜야 대전할 수 있어요.");
            }
        } else if (request == REQ_DISCOVERABLE) {
            if (result == RESULT_CANCELED) {
                toPage("status", "검색 허용을 거절했어요. 이미 등록(페어링)된 상대만 연결할 수 있어요.");
            }
        }
    }

    private void makeDiscoverable() {
        stopScan();
        link.host();
        Intent intent = new Intent(BluetoothAdapter.ACTION_REQUEST_DISCOVERABLE);
        intent.putExtra(BluetoothAdapter.EXTRA_DISCOVERABLE_DURATION, 180);
        startActivityForResult(intent, REQ_DISCOVERABLE);
    }

    private void startScan() {
        stopScan();
        link.close();
        IntentFilter filter = new IntentFilter(BluetoothDevice.ACTION_FOUND);
        filter.addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED);
        // System broadcasts still arrive at a receiver that is not exported.
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(receiver, filter);
        receiverRegistered = true;

        Set<BluetoothDevice> paired = adapter.getBondedDevices();
        if (paired != null) for (BluetoothDevice d : paired) report(d, true);

        if (Build.VERSION.SDK_INT < 31 && Build.VERSION.SDK_INT >= 28) {
            LocationManager location = (LocationManager) getSystemService(LOCATION_SERVICE);
            if (location != null && !location.isLocationEnabled()) {
                toPage("status", "새 기기를 찾으려면 위치(GPS)를 켜 주세요.");
                return;
            }
        }
        if (!adapter.startDiscovery()) toPage("error", "검색을 시작할 수 없어요. 블루투스를 껐다 켜 보세요.");
    }

    private void stopScan() {
        if (!receiverRegistered) return;
        unregisterReceiver(receiver);
        receiverRegistered = false;
        try {
            adapter.cancelDiscovery();
        } catch (SecurityException ignored) {
            // permission was revoked while running
        }
    }

    private void report(BluetoothDevice d, boolean paired) {
        String name = d.getName();
        if (name == null || name.isEmpty()) return;
        try {
            toPage("device", new JSONObject().put("name", name).put("address", d.getAddress()).put("paired", paired).toString());
        } catch (JSONException ignored) {
            // cannot happen with string and boolean values
        }
    }

    private final BroadcastReceiver receiver = new BroadcastReceiver() {
        @Override
        @SuppressWarnings("deprecation")
        public void onReceive(Context context, Intent intent) {
            if (BluetoothDevice.ACTION_FOUND.equals(intent.getAction())) {
                BluetoothDevice d = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                if (d != null) report(d, d.getBondState() == BluetoothDevice.BOND_BONDED);
            } else {
                toPage("status", "검색이 끝났어요. 상대 이름을 누르거나, 안 보이면 다시 찾기.");
            }
        }
    };

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.goBack && goBack()", handled -> {
            if (!"true".equals(handled)) finish();
        });
    }

    @Override
    protected void onDestroy() {
        stopScan();
        if (link != null) link.close();
        web.destroy();
        super.onDestroy();
    }
}
