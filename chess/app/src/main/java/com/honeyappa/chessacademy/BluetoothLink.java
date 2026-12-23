package com.honeyappa.chessacademy;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothServerSocket;
import android.bluetooth.BluetoothSocket;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * One Bluetooth Classic (RFCOMM) connection that exchanges text lines.
 * Every host/connect/close starts a new "session"; events of older sessions are dropped.
 * Permissions are checked by MainActivity before these methods are called.
 */
@SuppressLint("MissingPermission")
final class BluetoothLink {
    interface Listener {
        void onEvent(String type, String data);
    }

    private static final UUID SERVICE = UUID.fromString("6f1c2b7e-8f0a-4a4e-9a57-3c2d9b1e5a10");
    private static final int MAX_LINE = 512;

    private final BluetoothAdapter adapter;
    private final Listener listener;
    private final ExecutorService writer = Executors.newSingleThreadExecutor();

    private int session;
    private BluetoothServerSocket server;
    private BluetoothSocket socket;

    BluetoothLink(BluetoothAdapter adapter, Listener listener) {
        this.adapter = adapter;
        this.listener = listener;
    }

    synchronized void host() {
        close();
        final int mine = session;
        final BluetoothServerSocket s;
        try {
            s = adapter.listenUsingRfcommWithServiceRecord("ChessAcademy", SERVICE);
        } catch (IOException | SecurityException e) {
            listener.onEvent("error", "방을 만들 수 없어요. 블루투스를 확인해 주세요.");
            return;
        }
        server = s;
        listener.onEvent("status", "상대를 기다리는 중… (상대는 ‘상대 찾기’를 누르세요)");
        new Thread(() -> {
            try {
                BluetoothSocket accepted = s.accept();
                s.close(); // one opponent only
                run(mine, accepted);
            } catch (IOException | SecurityException e) {
                emit(mine, "error", "연결 대기가 끝났어요. 다시 시도해 주세요.");
            }
        }).start();
    }

    synchronized void connect(String address) {
        close();
        final int mine = session;
        final BluetoothSocket s;
        try {
            adapter.cancelDiscovery(); // discovery makes connecting slow and flaky
            BluetoothDevice device = adapter.getRemoteDevice(address);
            s = device.createRfcommSocketToServiceRecord(SERVICE);
        } catch (IOException | IllegalArgumentException | SecurityException e) {
            listener.onEvent("error", "연결할 수 없어요.");
            return;
        }
        socket = s;
        new Thread(() -> {
            try {
                s.connect();
                run(mine, s);
            } catch (IOException | SecurityException e) {
                closeQuietly(s);
                emit(mine, "error", "연결 실패. 상대가 ‘방 만들기’를 눌렀는지 확인해 주세요.");
            }
        }).start();
    }

    /** Reads lines until the connection ends. */
    private void run(int mine, BluetoothSocket s) {
        synchronized (this) {
            if (mine != session) {
                closeQuietly(s);
                return;
            }
            socket = s;
        }
        try {
            InputStream in = s.getInputStream();
            BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            String name = s.getRemoteDevice().getName();
            emit(mine, "connected", name == null ? "상대" : name);
            StringBuilder line = new StringBuilder();
            for (int c = reader.read(); c >= 0; c = reader.read()) {
                if (c == '\n') {
                    emit(mine, "message", line.toString());
                    line.setLength(0);
                } else if (line.length() < MAX_LINE) {
                    line.append((char) c);
                } else {
                    break; // not our protocol
                }
            }
        } catch (IOException | SecurityException e) {
            // reported as "closed" below
        }
        closeQuietly(s);
        emit(mine, "closed", "");
    }

    void send(String line) {
        final BluetoothSocket s;
        synchronized (this) {
            s = socket;
        }
        if (s == null) return;
        writer.execute(() -> {
            try {
                OutputStream out = s.getOutputStream();
                out.write((line + "\n").getBytes(StandardCharsets.UTF_8));
                out.flush();
            } catch (IOException e) {
                closeQuietly(s); // the read loop reports "closed"
            }
        });
    }

    synchronized void close() {
        session++;
        final BluetoothSocket s = socket;
        closeQuietly(server);
        server = null;
        socket = null;
        // Close after queued messages (such as "resign") have been written.
        if (s != null) writer.execute(() -> closeQuietly(s));
    }

    private synchronized void emit(int mine, String type, String data) {
        if (mine == session) listener.onEvent(type, data);
    }

    private static void closeQuietly(AutoCloseable c) {
        if (c == null) return;
        try {
            c.close();
        } catch (Exception ignored) {
            // already closed
        }
    }
}
