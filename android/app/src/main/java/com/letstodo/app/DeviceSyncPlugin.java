package com.letstodo.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.qrcode.QRCodeWriter;
import com.journeyapps.barcodescanner.*;
import java.io.ByteArrayOutputStream;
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
    private volatile SyncHost host;
    private final Map<String, CompletableFuture<JSONObject>> replies = new ConcurrentHashMap<>();
    private static final String NAME = Build.MANUFACTURER + " " + Build.MODEL;
    private JSONObject saved;
    private JSONArray roster = new JSONArray();
    private String qrPayload;
    private String qrImage;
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
            roster = new JSONArray(prefs.getString("roster", "[]"));
        } catch (Exception ex) {
            transport = null;
            error = "Ключ подключения недоступен. Перезапустите приложение и подключите устройство заново";
            return;
        }
        if (saved == null && !"[]".equals(prefs.getString("members", "[]"))) {
            worker.execute(() -> {
                try { startHost(); }
                catch (Exception failure) { error = "Не удалось запустить локальную группу"; }
                changed();
            });
        }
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
        JSObject state = new JSObject(); state.put("available", transport != null); state.put("deviceId", transport == null ? "" : transport.deviceId); state.put("client", saved != null); state.put("error", error); state.put("lastSync", lastSync); state.put("pairing", pairing);
        JSONArray devices = host == null ? new JSONArray() : host.devices();
        if (saved != null) {
            boolean online = transport.connected() && !pairing;
            devices.put(new JSONObject().put("id", saved.getString("deviceId")).put("name", saved.optString("name", "Устройство"))
                .put("platform", saved.optString("platform", "Windows")).put("status", online ? "online" : "offline").put("pairedAt", saved.optLong("pairedAt")).put("lastConnectedAt", lastConnectedAt));
            for (int i = 0; i < roster.length(); i++) {
                JSONObject member = new JSONObject(roster.getJSONObject(i).toString());
                if (!online) member.put("status", "offline");
                devices.put(member);
            }
        }
        state.put("devices", devices);
        state.put("pending", host == null ? new JSONArray() : host.requests());
        JSONObject offer = host == null ? null : host.publicOffer();
        if (offer != null) {
            String payload = offer.getString("qrPayload");
            if (!payload.equals(qrPayload)) {
                qrImage = qrImage(payload);
                qrPayload = payload;
            }
            state.put("offer", new JSONObject().put("id", offer.getString("offerId")).put("code", offer.getString("code"))
                .put("addresses", offer.getJSONArray("addresses")).put("port", offer.getInt("port"))
                .put("expiresAt", offer.getLong("expiresAt")).put("qrDataUrl", qrImage));
        }
        return state;
    }

    private static String qrImage(String payload) throws Exception {
        var matrix = new QRCodeWriter().encode(payload, BarcodeFormat.QR_CODE, 260, 260);
        int size = matrix.getWidth();
        int[] pixels = new int[size * size];
        for (int y = 0; y < size; y++) for (int x = 0; x < size; x++) pixels[y * size + x] = matrix.get(x, y) ? 0xff111315 : 0xffffffff;
        Bitmap bitmap = Bitmap.createBitmap(pixels, size, size, Bitmap.Config.ARGB_8888);
        try (ByteArrayOutputStream png = new ByteArrayOutputStream()) {
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, png);
            return "data:image/png;base64," + android.util.Base64.encodeToString(png.toByteArray(), android.util.Base64.NO_WRAP);
        } finally { bitmap.recycle(); }
    }

    private void startHost() throws Exception {
        if (host != null) return;
        host = new SyncHost(transport.deviceId, NAME, transport.privateKey, new JSONArray(prefs.getString("members", "[]")), new SyncHost.Listener() {
            @Override public void save(JSONArray devices) throws Exception {
                if (!prefs.edit().putString("members", devices.toString()).commit()) throw new IllegalStateException("Не удалось сохранить список устройств");
            }
            @Override public void changed() {
                if (!worker.isShutdown()) try { worker.execute(DeviceSyncPlugin.this::changed); }
                catch (RejectedExecutionException ignored) {}
            }
            @Override public JSONObject exchange(String deviceId, JSONObject message) throws Exception {
                String requestId = UUID.randomUUID().toString();
                CompletableFuture<JSONObject> reply = new CompletableFuture<>();
                replies.put(requestId, reply);
                try {
                    JSObject event = new JSObject(); event.put("requestId", requestId); event.put("deviceId", deviceId); event.put("message", message);
                    notifyListeners("syncMessage", event);
                    return reply.get(12, TimeUnit.SECONDS);
                } catch (TimeoutException timeout) {
                    return new JSONObject().put("type", "sync.result").put("ok", false).put("error", "Приложение не ответило на запрос синхронизации");
                } finally { replies.remove(requestId); }
            }
        });
    }

    private void rememberRoster() throws JSONException {
        JSONArray group = transport.groupDevices;
        JSONArray others = new JSONArray();
        if (group != null && group.length() <= SyncHost.MAX_MEMBERS + 1) {
            for (int i = 0; i < group.length(); i++) {
                JSONObject device = group.optJSONObject(i);
                if (device == null) continue;
                String id = device.optString("id");
                if (id.isEmpty() || id.equals(transport.deviceId)) continue;
                if (id.equals(saved.getString("deviceId"))) {
                    saved.put("name", device.optString("name", saved.optString("name")));
                    saved.put("platform", device.optString("platform", "Windows"));
                } else {
                    others.put(new JSONObject().put("id", id).put("name", device.optString("name"))
                        .put("platform", device.optString("platform")).put("status", device.optString("status"))
                        .put("pairedAt", device.optLong("pairedAt")).put("lastConnectedAt", device.optLong("lastConnectedAt")).put("canUnpair", false));
                }
            }
        }
        roster = others;
    }
    private void changed() { try { notifyListeners("stateChanged", state()); } catch (Exception ignored) {} }
    private interface Job { void run() throws Exception; }
    private void execute(PluginCall call, Job job) { worker.execute(() -> { try { if (transport == null) throw new Exception(error); job.run(); } catch (Exception ex) { error = ex.getMessage() == null ? "Не удалось подключиться. Проверьте Wi-Fi и приложение на компьютере" : ex.getMessage(); if (transport != null) transport.close(); pairing = false; changed(); call.reject(error, ex); } }); }
    @PluginMethod public void getState(PluginCall call) { execute(call, () -> call.resolve(state())); }
    @PluginMethod public void createOffer(PluginCall call) { execute(call, () -> {
        if (saved != null || pairing) throw new Exception("Код создаётся на основном устройстве группы");
        startHost();
        host.createOffer();
        error = "";
        call.resolve(state()); changed();
    }); }
    @PluginMethod public void cancelOffer(PluginCall call) { execute(call, () -> {
        if (host != null) host.cancelOffer();
        error = "";
        call.resolve(state()); changed();
    }); }
    @PluginMethod public void respond(PluginCall call) {
        String requestId = call.getString("requestId", "");
        CompletableFuture<JSONObject> reply = replies.get(requestId);
        JSONObject response = call.getObject("response");
        JSObject result = new JSObject(); result.put("ok", reply != null && response != null && reply.complete(response)); call.resolve(result);
    }
    @PluginMethod public void pair(PluginCall call) { execute(call, () -> {
        if (pairing || saved != null || (host != null ? host.hasParticipants() : !"[]".equals(prefs.getString("members", "[]")))) {
            throw new Exception("Сначала завершите текущее подключение или выйдите из группы");
        }
        String code = call.getString("code", "").replaceAll("\\s", "");
        String qr = call.getString("qr", "");
        List<JSONObject> offers = new ArrayList<>();
        if (!qr.isEmpty()) {
            URI uri = new URI(qr);
            if (!"lets-todo".equals(uri.getScheme()) || !"pair".equals(uri.getHost()) || uri.getRawQuery() == null || !uri.getRawQuery().startsWith("data=")) throw new Exception("Это не QR-код подключения Lets Todo");
            JSONObject payload = new JSONObject(new String(SyncCrypto.decode(uri.getRawQuery().substring(5)), java.nio.charset.StandardCharsets.UTF_8));
            if (payload.optInt("v") != 1 || payload.optLong("expiresAt") <= System.currentTimeMillis()) throw new Exception("QR-код устарел. Создайте новый на основном устройстве");
            code = payload.getString("code");
            JSONArray addresses = payload.getJSONArray("addresses");
            for (int i = 0; i < addresses.length(); i++) { JSONObject offer = new JSONObject(payload.toString()); offer.put("host", addresses.getString(i)); offers.add(offer); }
        } else {
            if (!code.matches("[0-9]{6}")) throw new Exception("Введите шестизначный код");
            for (JSONObject offer : SyncTransport.discover(call.getString("host", ""))) {
                if (offer.optBoolean("pairingAvailable") && !transport.deviceId.equals(offer.optString("deviceId"))) offers.add(offer);
            }
            if (offers.size() > 1) throw new Exception("Найдено несколько устройств с активным кодом. Укажите IP-адрес нужного устройства");
        }
        if (host != null) { host.close(); host = null; }
        Exception failure = new Exception("Устройство не найдено. Проверьте общую сеть и откройте код подключения");
        for (JSONObject offer : offers) {
            try {
                if (transport.deviceId.equals(offer.optString("deviceId"))) continue;
                String verification = transport.beginPair(offer, code, NAME);
                pairing = true; error = "";
                JSObject result = new JSObject(); result.put("verificationCode", verification); result.put("name", offer.optString("name", "Устройство"));
                call.resolve(result); changed(); return;
            } catch (Exception ex) { failure = ex; transport.close(); }
        }
        throw failure;
    }); }
    @PluginMethod public void confirm(PluginCall call) { execute(call, () -> {
        String requestId = call.getString("requestId", "join");
        if (!"join".equals(requestId) && !"android".equals(requestId)) {
            JSObject result = new JSObject();
            result.put("ok", host != null && host.confirm(requestId, call.getBoolean("accepted", false)));
            call.resolve(result);
            return;
        }
        if (!pairing) throw new Exception("Сопряжение уже завершено или истекло. Создайте новый код");
        if (!call.getBoolean("accepted", false)) { transport.close(); pairing = false; call.resolve(state()); changed(); return; }
        transport.finishPair();
        // Persist only after the user has checked the verification code on both devices.
        saved = transport.peer; saved.remove("code"); saved.remove("expiresAt");
        saved.put("pairedAt", System.currentTimeMillis());
        rememberRoster();
        lastConnectedAt = System.currentTimeMillis(); lastSync = lastConnectedAt;
        if (!prefs.edit().putString("peer", saved.toString()).putString("roster", roster.toString())
            .putLong("lastConnectedAt", lastConnectedAt).commit()) {
            saved = null;
            roster = new JSONArray();
            throw new IllegalStateException("Не удалось сохранить подключение");
        }
        pairing = false; error = "";
        call.resolve(state()); changed();
    }); }
    @PluginMethod public void exchange(PluginCall call) { execute(call, () -> {
        if (pairing || saved == null) throw new Exception("Сначала подключитесь к группе");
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
                    if (!found) throw new Exception("Основное устройство недоступно. Проверьте общую сеть и откройте на нём Lets Todo");
                }
                connectedNow = true;
            }
            JSONObject snapshot = call.getObject("snapshot");
            if (snapshot == null) throw new Exception("Нет данных для синхронизации");
            JSONObject received = transport.exchange(snapshot); lastSync = System.currentTimeMillis();
            String previousRoster = roster.toString();
            rememberRoster();
            if (connectedNow) lastConnectedAt = lastSync;
            if (connectedNow || !previousRoster.equals(roster.toString())) {
                prefs.edit().putString("peer", saved.toString()).putString("roster", roster.toString())
                    .putLong("lastConnectedAt", lastConnectedAt).apply();
            }
            error = "";
            JSObject result = new JSObject(); result.put("snapshot", received); call.resolve(result); changed();
        } catch (Exception ex) { transport.close(); throw ex; }
    }); }
    @PluginMethod public void unpair(PluginCall call) { execute(call, () -> {
        String id = call.getString("deviceId", "");
        if (saved == null) {
            if (host != null) host.remove(id);
            call.resolve(state()); changed(); return;
        }
        if (!id.isEmpty() && !id.equals(saved.optString("deviceId"))) throw new Exception("Управляйте участниками на основном устройстве");
        if (transport.connected()) transport.unpair(); else transport.close();
        if (!prefs.edit().remove("peer").remove("lastConnectedAt").remove("roster").commit()) {
            throw new IllegalStateException("Не удалось сохранить отключение");
        }
        saved = null; roster = new JSONArray(); pairing = false; lastSync = 0; lastConnectedAt = 0; error = "";
        call.resolve(state()); changed();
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
    @Override protected void handleOnDestroy() {
        worker.shutdownNow();
        if (host != null) host.close();
        if (transport != null) transport.close();
    }
}
