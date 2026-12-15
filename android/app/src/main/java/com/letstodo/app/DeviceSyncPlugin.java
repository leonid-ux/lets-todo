package com.letstodo.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import com.journeyapps.barcodescanner.*;
import java.net.URI;
import java.security.KeyStore;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.*;

@CapacitorPlugin(name = "DeviceSync")
public class DeviceSyncPlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private SharedPreferences prefs;
    private SyncTransport transport;
    private JSONObject saved;
    private boolean pairing;
    private String error = "";
    private long lastSync;
    private long lastConnectedAt;
    private static final String KEY_ALIAS = "lets-todo-device-sync-v1";

    @Override public void load() {
        prefs = getContext().getSharedPreferences("device-sync", Context.MODE_PRIVATE);
        try {
            String id = prefs.getString("id", UUID.randomUUID().toString());
            byte[] privateKey;
            String stored = prefs.getString("secret", "");
            if (stored.isEmpty()) { privateKey = SyncCrypto.random(32); prefs.edit().putString("id", id).putString("secret", protect(privateKey)).commit(); }
            else privateKey = unprotect(stored);
            transport = new SyncTransport(id, privateKey);
            lastConnectedAt = prefs.getLong("lastConnectedAt", 0L);
            lastSync = lastConnectedAt;
            String peer = prefs.getString("peer", "");
            if (!peer.isEmpty()) saved = new JSONObject(peer);
        } catch (Exception ex) { error = "Ключ подключения недоступен. Перезапустите приложение и подключите компьютер заново"; prefs.edit().clear().commit(); }
    }
    private javax.crypto.SecretKey storageKey() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore"); store.load(null);
        if (!store.containsAlias(KEY_ALIAS)) {
            KeyGenerator generator = KeyGenerator.getInstance("AES", "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
            generator.generateKey();
        }
        return (javax.crypto.SecretKey) store.getKey(KEY_ALIAS, null);
    }
    private String protect(byte[] bytes) throws Exception { Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.ENCRYPT_MODE, storageKey()); return SyncCrypto.b64(SyncCrypto.join(cipher.getIV(), cipher.doFinal(bytes))); }
    private byte[] unprotect(String value) throws Exception { byte[] bytes = SyncCrypto.decode(value); Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.DECRYPT_MODE, storageKey(), new GCMParameterSpec(128, Arrays.copyOf(bytes, 12))); return cipher.doFinal(Arrays.copyOfRange(bytes, 12, bytes.length)); }
    private JSObject state() throws Exception {
        JSObject state = new JSObject(); state.put("available", transport != null); state.put("deviceId", transport == null ? "" : transport.deviceId); state.put("client", true); state.put("error", error); state.put("lastSync", lastSync); state.put("pairing", pairing);
        JSONArray devices = new JSONArray();
        if (saved != null) devices.put(new JSONObject().put("id", saved.getString("deviceId")).put("name", saved.optString("name", "Компьютер")).put("platform", "Windows").put("status", transport.connected() && !pairing ? "online" : "offline").put("lastSeen", lastConnectedAt).put("lastConnectedAt", lastConnectedAt));
        state.put("devices", devices); state.put("pending", new JSONArray()); return state;
    }
    private void changed() { try { notifyListeners("stateChanged", state()); } catch (Exception ignored) {} }
    private interface Job { void run() throws Exception; }
    private void execute(PluginCall call, Job job) { worker.execute(() -> { try { if (transport == null) throw new Exception(error); job.run(); } catch (Exception ex) { error = ex.getMessage() == null ? "Не удалось подключиться. Проверьте Wi-Fi и приложение на компьютере" : ex.getMessage(); if (transport != null) transport.close(); pairing = false; changed(); call.reject(error, ex); } }); }
    @PluginMethod public void getState(PluginCall call) { execute(call, () -> call.resolve(state())); }
    @PluginMethod public void pair(PluginCall call) { execute(call, () -> {
        if (pairing) throw new Exception("Сначала завершите текущее подключение");
        String code = call.getString("code", "").replaceAll("\\s", "");
        String qr = call.getString("qr", "");
        List<JSONObject> offers = new ArrayList<>();
        if (!qr.isEmpty()) {
            URI uri = new URI(qr);
            if (!"lets-todo".equals(uri.getScheme()) || !"pair".equals(uri.getHost()) || uri.getRawQuery() == null || !uri.getRawQuery().startsWith("data=")) throw new Exception("Это не QR-код подключения Lets Todo");
            JSONObject payload = new JSONObject(new String(SyncCrypto.decode(uri.getRawQuery().substring(5)), java.nio.charset.StandardCharsets.UTF_8));
            if (payload.optInt("v") != 1 || payload.optLong("expiresAt") <= System.currentTimeMillis()) throw new Exception("QR-код устарел. Создайте новый на компьютере");
            code = payload.getString("code");
            JSONArray addresses = payload.getJSONArray("addresses");
            for (int i = 0; i < addresses.length(); i++) { JSONObject offer = new JSONObject(payload.toString()); offer.put("host", addresses.getString(i)); offers.add(offer); }
        } else {
            if (!code.matches("[0-9]{6}")) throw new Exception("Введите шестизначный код с компьютера");
            for (JSONObject offer : SyncTransport.discover(call.getString("host", ""))) if (offer.optBoolean("pairingAvailable")) offers.add(offer);
        }
        Exception failure = new Exception("Компьютер не найден. Откройте на нём код подключения, проверьте общую Wi-Fi-сеть или укажите IP-адрес");
        for (JSONObject offer : offers) {
            try {
                String verification = transport.beginPair(offer, code, Build.MANUFACTURER + " " + Build.MODEL);
                pairing = true; error = "";
                JSObject result = new JSObject(); result.put("verificationCode", verification); result.put("name", offer.optString("name", "Компьютер"));
                call.resolve(result); changed(); return;
            } catch (Exception ex) { failure = ex; transport.close(); }
        }
        throw failure;
    }); }
    @PluginMethod public void confirm(PluginCall call) { execute(call, () -> {
        if (!pairing) throw new Exception("Сопряжение уже завершено или истекло. Создайте новый код");
        if (!call.getBoolean("accepted", false)) { transport.close(); pairing = false; call.resolve(state()); changed(); return; }
        transport.finishPair();
        // Persist only after the user has checked the verification code on both devices.
        saved = transport.peer; saved.remove("code"); saved.remove("expiresAt");
        lastConnectedAt = System.currentTimeMillis(); lastSync = lastConnectedAt;
        prefs.edit().putString("peer", saved.toString()).putLong("lastConnectedAt", lastConnectedAt).commit(); pairing = false; error = "";
        call.resolve(state()); changed();
    }); }
    @PluginMethod public void exchange(PluginCall call) { execute(call, () -> {
        if (pairing || saved == null) throw new Exception("Сначала подключите компьютер");
        try {
            boolean connectedNow = false;
            if (!transport.connected()) {
                try { transport.reconnect(saved); }
                catch (Exception initial) {
                    transport.close(); boolean found = false;
                    for (JSONObject peer : SyncTransport.discover("")) if (saved.getString("deviceId").equals(peer.optString("deviceId"))) {
                        JSONObject updated = new JSONObject(saved.toString()).put("host", peer.getString("host")).put("port", peer.getInt("port"));
                        transport.reconnect(updated); saved = updated; prefs.edit().putString("peer", saved.toString()).apply(); found = true; break;
                    }
                    if (!found) throw new Exception("Компьютер недоступен. Проверьте общую Wi-Fi-сеть и запустите Lets Todo на Windows");
                }
                connectedNow = true;
            }
            JSONObject snapshot = call.getObject("snapshot");
            if (snapshot == null) throw new Exception("Нет данных для синхронизации");
            JSONObject received = transport.exchange(snapshot); lastSync = System.currentTimeMillis();
            if (connectedNow) { lastConnectedAt = lastSync; prefs.edit().putLong("lastConnectedAt", lastConnectedAt).apply(); }
            error = "";
            JSObject result = new JSObject(); result.put("snapshot", received); call.resolve(result); changed();
        } catch (Exception ex) { transport.close(); throw ex; }
    }); }
    @PluginMethod public void unpair(PluginCall call) { execute(call, () -> {
        if (transport.connected()) transport.unpair(); else transport.close();
        saved = null; pairing = false; lastSync = 0; lastConnectedAt = 0; error = "";
        prefs.edit().remove("peer").remove("lastConnectedAt").commit(); call.resolve(state()); changed();
    }); }
    @PluginMethod public void scan(PluginCall call) {
        ScanOptions options = new ScanOptions()
            .setCaptureActivity(PairQrActivity.class)
            .setDesiredBarcodeFormats(ScanOptions.QR_CODE)
            .setBeepEnabled(false)
            .setOrientationLocked(false);
        startActivityForResult(call, options.createScanIntent(getContext()), "scanResult");
    }
    @ActivityCallback private void scanResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        ScanIntentResult scan = ScanIntentResult.parseActivityResult(result.getResultCode(), result.getData());
        JSObject value = new JSObject(); value.put("cancelled", scan.getContents() == null); value.put("value", scan.getContents()); call.resolve(value);
    }
    @Override protected void handleOnDestroy() { if (transport != null) transport.close(); worker.shutdownNow(); }
}
