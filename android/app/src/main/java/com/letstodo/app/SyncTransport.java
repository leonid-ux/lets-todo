package com.letstodo.app;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import org.json.*;

/** Wire-compatible with sync-service.cjs; contains no Android APIs so it can be tested on the JVM. */
final class SyncTransport implements AutoCloseable {
    static final int MAX_FRAME = 1024 * 1024;
    private Socket socket;
    private BufferedInputStream input;
    private byte[] sessionKey;
    private final Set<String> seen = new HashSet<>();
    final byte[] privateKey;
    final String deviceId;
    JSONObject peer;
    JSONArray groupDevices;

    SyncTransport(String deviceId, byte[] privateKey) { this.deviceId = deviceId; this.privateKey = privateKey; }
    static List<JSONObject> discover(String host) throws Exception {
        Map<String, JSONObject> found = new LinkedHashMap<>();
        try (DatagramSocket udp = new DatagramSocket()) {
            udp.setBroadcast(true); udp.setSoTimeout(250);
            Set<InetAddress> targets = new HashSet<>();
            if (host != null && !host.trim().isEmpty()) targets.add(InetAddress.getByName(host.trim()));
            else {
                targets.add(InetAddress.getByName("255.255.255.255"));
                Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
                while (interfaces.hasMoreElements()) for (InterfaceAddress address : interfaces.nextElement().getInterfaceAddresses()) if (address.getBroadcast() != null) targets.add(address.getBroadcast());
            }
            byte[] request = SyncCrypto.utf8("{\"type\":\"lets-todo.discover\",\"version\":1}");
            for (InetAddress target : targets) { try { udp.send(new DatagramPacket(request, request.length, target, 45454)); } catch (IOException ignored) {} }
            long deadline = System.currentTimeMillis() + 1800;
            while (System.currentTimeMillis() < deadline) {
                DatagramPacket packet = new DatagramPacket(new byte[8192], 8192);
                try {
                    udp.receive(packet);
                    JSONObject service = new JSONObject(new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8));
                    if ("lets-todo.service".equals(service.optString("type")) && service.optInt("version") == 1) {
                        service.put("host", packet.getAddress().getHostAddress());
                        found.put(service.getString("deviceId"), service);
                    }
                } catch (SocketTimeoutException ignored) {} catch (JSONException ignored) {}
            }
        }
        return new ArrayList<>(found.values());
    }
    void connect(String host, int port) throws Exception {
        close();
        socket = new Socket(); socket.connect(new InetSocketAddress(host, port), 3500); socket.setSoTimeout(15000); socket.setTcpNoDelay(true);
        input = new BufferedInputStream(socket.getInputStream());
    }
    void send(JSONObject value) throws Exception {
        writeFrame(socket, value);
    }
    static void writeFrame(Socket socket, JSONObject value) throws Exception {
        byte[] bytes = SyncCrypto.utf8(value.toString() + "\n");
        if (bytes.length > MAX_FRAME) throw new IOException("Слишком много данных для одного сеанса синхронизации");
        socket.getOutputStream().write(bytes); socket.getOutputStream().flush();
    }
    JSONObject receive() throws Exception {
        return readFrame(input);
    }
    static JSONObject readFrame(BufferedInputStream input) throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        int next;
        while ((next = input.read()) != -1) {
            if (next == '\n') {
                JSONObject message = new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
                if ("error".equals(message.optString("type"))) throw new IOException(message.optString("message", "Подключение отклонено"));
                return message;
            }
            if (bytes.size() >= MAX_FRAME) throw new IOException("Ответ устройства слишком большой");
            bytes.write(next);
        }
        throw new IOException("Соединение с устройством закрыто");
    }
    JSONObject secureReceive() throws Exception {
        JSONObject frame = receive();
        String iv = frame.optString("iv");
        if (!seen.add(iv)) throw new IOException("Повторный защищённый пакет");
        if (seen.size() > 4096) throw new IOException("Необходимо обновить защищённую сессию");
        return SyncCrypto.decrypt(sessionKey, frame);
    }
    String beginPair(JSONObject offer, String code, String name) throws Exception {
        connect(offer.getString("host"), offer.getInt("port"));
        String publicKey = SyncCrypto.publicKey(privateKey);
        String serverKey = offer.getString("publicKey"), offerId = offer.getString("offerId");
        sessionKey = SyncCrypto.derive(SyncCrypto.secret(privateKey, serverKey), SyncCrypto.hash(SyncCrypto.utf8("lets-todo/pair/" + offerId + "/" + code)));
        JSONObject device = new JSONObject().put("id", deviceId).put("name", name).put("platform", "Android");
        send(new JSONObject().put("type", "pair.request").put("version", 1).put("offerId", offerId).put("code", code).put("device", device).put("publicKey", publicKey));
        JSONObject challenge = receive();
        // The transcript order is part of protocol v1. JSON.stringify on Windows preserves this order.
        String transcript = pairTranscript(offerId, offer.getString("deviceId"), deviceId, serverKey, publicKey);
        if (!"pair.challenge".equals(challenge.optString("type")) || !serverKey.equals(challenge.optString("serverPublicKey")) || !MessageDigest.isEqual(SyncCrypto.hmac(sessionKey, SyncCrypto.utf8("server:" + transcript)), SyncCrypto.decode(challenge.optString("proof")))) throw new IOException("Не удалось подтвердить подлинность устройства");
        peer = new JSONObject(offer.toString());
        return verificationCode(sessionKey, transcript);
    }
    static String pairTranscript(String offerId, String server, String client, String serverKey, String clientKey) {
        return "{\"version\":1,\"offerId\":" + quote(offerId) + ",\"server\":" + quote(server) + ",\"client\":" + quote(client) + ",\"serverPublicKey\":" + quote(serverKey) + ",\"clientPublicKey\":" + quote(clientKey) + "}";
    }
    // Android JSONObject escapes solidus while JSON.stringify leaves it literal.
    private static String quote(String value) { return JSONObject.quote(value).replace("\\/", "/"); }
    static String verificationCode(byte[] key, String transcript) throws Exception {
        byte[] verification = SyncCrypto.hmac(key, SyncCrypto.utf8("verify:" + transcript));
        long number = ((verification[0] & 255L) << 24) | ((verification[1] & 255L) << 16) | ((verification[2] & 255L) << 8) | (verification[3] & 255L);
        return String.format(Locale.US, "%06d", number % 1000000);
    }
    void finishPair() throws Exception {
        socket.setSoTimeout(120000);
        JSONObject response = secureReceive();
        if (!"pair.accepted".equals(response.optString("type")) || !peer.getString("deviceId").equals(response.optString("deviceId"))) throw new IOException("Устройство не подтвердило подключение");
        groupDevices = response.optJSONArray("groupDevices");
        socket.setSoTimeout(15000);
    }
    void reconnect(JSONObject saved) throws Exception {
        connect(saved.getString("host"), saved.getInt("port")); peer = saved;
        String nonce = SyncCrypto.b64(SyncCrypto.random(32));
        send(new JSONObject().put("type", "session.hello").put("deviceId", deviceId).put("clientNonce", nonce));
        JSONObject challenge = receive();
        if (!"session.challenge".equals(challenge.optString("type")) || !saved.getString("publicKey").equals(challenge.optString("serverPublicKey"))) throw new IOException("Ключ компьютера изменился. Выполните сопряжение заново");
        String serverNonce = challenge.getString("serverNonce");
        if (SyncCrypto.decode(serverNonce).length != 32) throw new IOException("Некорректная сессия");
        sessionKey = SyncCrypto.derive(SyncCrypto.secret(privateKey, saved.getString("publicKey")), SyncCrypto.hash(SyncCrypto.join(SyncCrypto.decode(nonce), SyncCrypto.decode(serverNonce))));
        send(new JSONObject().put("type", "session.authenticate").put("deviceId", deviceId).put("clientNonce", nonce).put("serverNonce", serverNonce).put("proof", SyncCrypto.b64(SyncCrypto.hmac(sessionKey, SyncCrypto.utf8("session:" + deviceId + ":" + nonce + ":" + serverNonce)))));
        JSONObject accepted = secureReceive();
        if (!"session.accepted".equals(accepted.optString("type")) || !saved.getString("deviceId").equals(accepted.optString("deviceId"))) throw new IOException("Подключение не подтверждено");
    }
    JSONObject exchange(JSONObject snapshot) throws Exception {
        send(SyncCrypto.encrypt(sessionKey, new JSONObject().put("type", "sync.push").put("snapshot", snapshot)));
        JSONObject response = secureReceive();
        if (!"sync.result".equals(response.optString("type")) || !response.optBoolean("ok")) throw new IOException(response.optString("error", "Ошибка синхронизации"));
        groupDevices = response.optJSONArray("groupDevices");
        return response.getJSONObject("snapshot");
    }
    void unpair() throws Exception {
        send(SyncCrypto.encrypt(sessionKey, new JSONObject().put("type", "device.unpair").put("deviceId", deviceId)));
        JSONObject response = secureReceive();
        if (!"device.unpaired".equals(response.optString("type")) || !peer.optString("deviceId").equals(response.optString("deviceId"))) throw new IOException("Компьютер не подтвердил отключение устройства");
        close();
    }
    boolean connected() { return socket != null && !socket.isClosed() && sessionKey != null; }
    @Override public void close() { try { if (socket != null) socket.close(); } catch (IOException ignored) {} socket = null; input = null; sessionKey = null; seen.clear(); }
}
