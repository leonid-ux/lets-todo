package com.letstodo.app;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/** Hosts the same local protocol as the Windows service. */
final class SyncHost implements AutoCloseable {
    static final int MAX_MEMBERS = 4;
    private static final long OFFER_TTL = 300_000;
    private static final long REQUEST_TTL = 120_000;
    private static final String FULL = "В группе уже пять устройств";

    interface Listener {
        void save(JSONArray devices) throws Exception;
        void changed();
        JSONObject exchange(String deviceId, JSONObject message) throws Exception;
    }

    private final String id;
    private final String name;
    private final byte[] privateKey;
    private final String publicKey;
    private final Listener listener;
    private final Map<String, JSONObject> members = new LinkedHashMap<>();
    private final Map<String, Pairing> pending = new LinkedHashMap<>();
    private final Map<String, Socket> connected = new HashMap<>();
    private final Set<Socket> sockets = new HashSet<>();
    private final ExecutorService workers = Executors.newFixedThreadPool(12);
    private final ServerSocket server;
    private final DatagramSocket discovery;
    private Offer offer;
    private boolean closed;

    private static final class Offer {
        final String id = UUID.randomUUID().toString();
        final String code = String.format(Locale.US, "%06d", SyncCrypto.RANDOM.nextInt(1_000_000));
        final long expiresAt = System.currentTimeMillis() + OFFER_TTL;
        int attempts;
    }

    private static final class Pairing {
        final String requestId = UUID.randomUUID().toString();
        final JSONObject device;
        final String publicKey;
        final String code;
        final long expiresAt = System.currentTimeMillis() + REQUEST_TTL;
        final CompletableFuture<Boolean> decision = new CompletableFuture<>();

        Pairing(JSONObject device, String publicKey, String code) {
            this.device = device;
            this.publicKey = publicKey;
            this.code = code;
        }
    }

    SyncHost(String id, String name, byte[] privateKey, JSONArray saved, Listener listener) throws Exception {
        this.id = id;
        this.name = name;
        this.privateKey = privateKey;
        this.publicKey = SyncCrypto.publicKey(privateKey);
        this.listener = listener;
        for (int i = 0; i < saved.length(); i++) {
            JSONObject member = saved.getJSONObject(i);
            members.put(member.getString("id"), member);
        }
        ServerSocket tcp = new ServerSocket();
        DatagramSocket udp = null;
        try {
            try { tcp.bind(new InetSocketAddress("0.0.0.0", 45455)); }
            catch (BindException occupied) { tcp.bind(new InetSocketAddress("0.0.0.0", 0)); }
            udp = new DatagramSocket(null);
            udp.setReuseAddress(true);
            udp.setBroadcast(true);
            udp.bind(new InetSocketAddress("0.0.0.0", 45454));
        } catch (Exception failure) {
            tcp.close();
            if (udp != null) udp.close();
            workers.shutdownNow();
            throw failure;
        }
        server = tcp;
        discovery = udp;
        workers.execute(this::accept);
        workers.execute(this::discover);
    }

    private JSONObject identity() throws JSONException {
        return new JSONObject().put("deviceId", id).put("name", name).put("platform", "Android").put("port", server.getLocalPort());
    }

    private JSONArray addresses() throws SocketException {
        JSONArray result = new JSONArray();
        Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
        if (interfaces == null) return result;
        for (NetworkInterface network : Collections.list(interfaces)) {
            if (!network.isUp() || network.isLoopback()) continue;
            for (InetAddress address : Collections.list(network.getInetAddresses())) {
                if (address instanceof Inet4Address && !address.isLoopbackAddress()) result.put(address.getHostAddress());
            }
        }
        return result;
    }

    synchronized JSONObject createOffer() throws Exception {
        if (members.size() >= MAX_MEMBERS) throw new IOException(FULL);
        offer = new Offer();
        return publicOffer();
    }

    synchronized JSONObject publicOffer() throws Exception {
        if (offer == null || offer.expiresAt <= System.currentTimeMillis()) return null;
        JSONObject payload = identity().put("v", 1).put("offerId", offer.id).put("code", offer.code)
            .put("expiresAt", offer.expiresAt).put("publicKey", publicKey).put("addresses", addresses());
        return payload.put("qrPayload", "lets-todo://pair?data=" + SyncCrypto.b64(SyncCrypto.utf8(payload.toString())));
    }

    synchronized void cancelOffer() {
        offer = null;
    }

    synchronized JSONArray devices() throws JSONException {
        JSONArray result = new JSONArray();
        for (JSONObject member : members.values()) {
            String memberId = member.getString("id");
            result.put(new JSONObject().put("id", memberId).put("name", member.optString("name"))
                .put("platform", member.optString("platform")).put("pairedAt", member.optLong("pairedAt")).put("lastConnectedAt", member.optLong("lastConnectedAt"))
                .put("status", connected.containsKey(memberId) ? "online" : "offline"));
        }
        return result;
    }

    private synchronized JSONArray roster() throws JSONException {
        return devices().put(new JSONObject().put("id", id).put("name", name).put("platform", "Android").put("status", "online"));
    }

    synchronized JSONArray requests() throws JSONException {
        JSONArray result = new JSONArray();
        for (Pairing request : pending.values()) {
            if (!request.decision.isDone() && request.expiresAt > System.currentTimeMillis()) {
                result.put(new JSONObject().put("requestId", request.requestId).put("device", request.device)
                    .put("verificationCode", request.code).put("expiresAt", request.expiresAt));
            }
        }
        return result;
    }

    synchronized boolean hasParticipants() {
        return !members.isEmpty() || !pending.isEmpty();
    }

    synchronized boolean confirm(String requestId, boolean accepted) {
        Pairing request = pending.get(requestId);
        return request != null && request.expiresAt > System.currentTimeMillis() && request.decision.complete(accepted);
    }

    private void save() throws Exception {
        listener.save(new JSONArray(members.values()));
    }

    synchronized boolean remove(String memberId) throws Exception {
        if (!members.containsKey(memberId)) return false;
        JSONObject removed = members.remove(memberId);
        try { save(); }
        catch (Exception error) { members.put(memberId, removed); throw error; }
        closeSocket(connected.remove(memberId));
        return true;
    }

    private void accept() {
        while (!server.isClosed()) {
            try {
                Socket socket = server.accept();
                synchronized (this) {
                    if (closed || sockets.size() >= 10) { closeSocket(socket); continue; }
                    sockets.add(socket);
                    workers.execute(() -> serve(socket));
                }
            } catch (IOException ignored) { break; }
        }
    }

    private void discover() {
        while (!discovery.isClosed()) {
            try {
                DatagramPacket packet = new DatagramPacket(new byte[2048], 2048);
                discovery.receive(packet);
                JSONObject request = new JSONObject(new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8));
                if (!"lets-todo.discover".equals(request.optString("type")) || request.optInt("version") != 1) continue;
                JSONObject response = identity().put("type", "lets-todo.service").put("version", 1);
                synchronized (this) {
                    boolean active = offer != null && offer.expiresAt > System.currentTimeMillis();
                    response.put("pairingAvailable", active);
                    if (active) response.put("offerId", offer.id).put("publicKey", publicKey).put("expiresAt", offer.expiresAt);
                }
                byte[] bytes = SyncCrypto.utf8(response.toString());
                discovery.send(new DatagramPacket(bytes, bytes.length, packet.getAddress(), packet.getPort()));
            } catch (IOException ignored) {
                if (discovery.isClosed()) break;
            } catch (JSONException ignored) {}
        }
    }

    private synchronized Pairing preparePair(JSONObject message, byte[][] proof) throws Exception {
        if (message.optInt("version") != 1 || offer == null || offer.expiresAt <= System.currentTimeMillis()
            || !offer.id.equals(message.optString("offerId"))) throw new IOException("Предложение подключения недействительно");
        if (++offer.attempts > 8 || !MessageDigest.isEqual(SyncCrypto.utf8(offer.code), SyncCrypto.utf8(message.optString("code")))) {
            throw new IOException("Неверный или истёкший код");
        }
        JSONObject device = message.getJSONObject("device");
        String memberId = device.getString("id");
        if (memberId.isEmpty() || memberId.length() > 128 || id.equals(memberId)) throw new IOException("Некорректные данные устройства");
        if (pending.values().stream().anyMatch(request -> memberId.equals(request.device.optString("id")))) throw new IOException("Подключение уже ожидает подтверждения");
        long reserved = pending.values().stream().filter(request -> !members.containsKey(request.device.optString("id"))).count();
        if (!members.containsKey(memberId) && members.size() + reserved >= MAX_MEMBERS) throw new IOException(FULL);
        String key = message.getString("publicKey");
        String transcript = SyncTransport.pairTranscript(offer.id, id, memberId, publicKey, key);
        proof[0] = SyncCrypto.derive(SyncCrypto.secret(privateKey, key), SyncCrypto.hash(SyncCrypto.utf8("lets-todo/pair/" + offer.id + "/" + offer.code)));
        proof[1] = SyncCrypto.hmac(proof[0], SyncCrypto.utf8("server:" + transcript));
        JSONObject safeDevice = new JSONObject().put("id", memberId).put("name", limited(device.optString("name", "Устройство"), 80))
            .put("platform", limited(device.optString("platform"), 40));
        Pairing request = new Pairing(safeDevice, key, SyncTransport.verificationCode(proof[0], transcript));
        pending.put(request.requestId, request);
        return request;
    }

    private static String limited(String value, int size) { return value.substring(0, Math.min(value.length(), size)); }

    private byte[] pair(Socket socket, JSONObject message) throws Exception {
        byte[][] proof = new byte[2][];
        Pairing request = preparePair(message, proof);
        try {
            SyncTransport.writeFrame(socket, new JSONObject().put("type", "pair.challenge").put("version", 1)
                .put("serverPublicKey", publicKey).put("proof", SyncCrypto.b64(proof[1])));
            listener.changed();
            if (!request.decision.get(REQUEST_TTL, TimeUnit.MILLISECONDS)) throw new IOException("Подключение отклонено");
            String memberId = request.device.getString("id");
            synchronized (this) {
                if (closed || (!members.containsKey(memberId) && members.size() >= MAX_MEMBERS)) throw new IOException(FULL);
                JSONObject existing = members.get(memberId);
                long now = System.currentTimeMillis();
                long pairedAt = existing == null ? now : existing.optLong("pairedAt", now);
                JSONObject previous = members.put(memberId, new JSONObject(request.device.toString()).put("publicKey", request.publicKey)
                    .put("pairedAt", pairedAt).put("lastConnectedAt", now));
                try { save(); }
                catch (Exception error) {
                    if (previous == null) members.remove(memberId); else members.put(memberId, previous);
                    throw error;
                }
                closeSocket(connected.put(memberId, socket));
                offer = null;
                SyncTransport.writeFrame(socket, SyncCrypto.encrypt(proof[0], accepted("pair.accepted").put("groupDevices", roster())));
            }
            return proof[0];
        } finally {
            synchronized (this) { pending.remove(request.requestId); }
            listener.changed();
        }
    }

    private JSONObject accepted(String type) throws JSONException {
        return new JSONObject().put("type", type).put("version", 1).put("deviceId", id);
    }

    private byte[] authenticate(Socket socket, BufferedInputStream input, JSONObject hello) throws Exception {
        String memberId = hello.getString("deviceId");
        JSONObject member;
        synchronized (this) { member = members.get(memberId); }
        byte[] nonce = SyncCrypto.decode(hello.getString("clientNonce"));
        if (member == null || nonce.length != 32) throw new IOException("Устройство не сопряжено");
        byte[] serverNonce = SyncCrypto.random(32);
        String challenge = SyncCrypto.b64(serverNonce);
        SyncTransport.writeFrame(socket, new JSONObject().put("type", "session.challenge").put("version", 1)
            .put("serverNonce", challenge).put("serverPublicKey", publicKey));
        JSONObject auth = SyncTransport.readFrame(input);
        byte[] key = SyncCrypto.derive(SyncCrypto.secret(privateKey, member.getString("publicKey")), SyncCrypto.hash(SyncCrypto.join(nonce, serverNonce)));
        String clientNonce = SyncCrypto.b64(nonce);
        byte[] expected = SyncCrypto.hmac(key, SyncCrypto.utf8("session:" + memberId + ":" + clientNonce + ":" + challenge));
        if (!"session.authenticate".equals(auth.optString("type")) || !memberId.equals(auth.optString("deviceId"))
            || !clientNonce.equals(auth.optString("clientNonce")) || !challenge.equals(auth.optString("serverNonce"))
            || !MessageDigest.isEqual(expected, SyncCrypto.decode(auth.optString("proof")))) throw new IOException("Проверка сессии не пройдена");
        synchronized (this) {
            if (closed || members.get(memberId) != member) throw new IOException("Устройство не сопряжено");
            member.put("lastConnectedAt", System.currentTimeMillis());
            save();
            closeSocket(connected.put(memberId, socket));
            SyncTransport.writeFrame(socket, SyncCrypto.encrypt(key, accepted("session.accepted")));
        }
        listener.changed();
        return key;
    }

    private void serve(Socket socket) {
        String memberId = null;
        boolean secure = false;
        try {
            socket.setTcpNoDelay(true);
            socket.setSoTimeout(30_000);
            BufferedInputStream input = new BufferedInputStream(socket.getInputStream());
            JSONObject greeting = SyncTransport.readFrame(input);
            byte[] key;
            if ("pair.request".equals(greeting.optString("type"))) {
                memberId = greeting.getJSONObject("device").getString("id");
                key = pair(socket, greeting);
            } else if ("session.hello".equals(greeting.optString("type"))) {
                memberId = greeting.getString("deviceId");
                key = authenticate(socket, input, greeting);
            } else throw new IOException("Неизвестный запрос подключения");
            secure = true;
            socket.setSoTimeout(0);
            Set<String> seen = new HashSet<>();
            while (!socket.isClosed()) {
                JSONObject frame = SyncTransport.readFrame(input);
                if (!seen.add(frame.getString("iv")) || seen.size() > 4096) break;
                JSONObject message = SyncCrypto.decrypt(key, frame);
                String type = message.optString("type");
                if ("device.unpair".equals(type) && memberId.equals(message.optString("deviceId"))) {
                    synchronized (this) {
                        if (connected.get(memberId) != socket) break;
                        JSONObject previous = members.remove(memberId);
                        try { save(); }
                        catch (Exception error) { members.put(memberId, previous); throw error; }
                        SyncTransport.writeFrame(socket, SyncCrypto.encrypt(key, accepted("device.unpaired")));
                    }
                    break;
                }
                if (!"sync.push".equals(type) && !"sync.pull".equals(type)) break;
                JSONObject response = listener.exchange(memberId, message).put("groupDevices", roster());
                SyncTransport.writeFrame(socket, SyncCrypto.encrypt(key, response));
            }
        } catch (Exception error) {
            if (!secure) {
                try { SyncTransport.writeFrame(socket, new JSONObject().put("type", "error").put("message", error.getMessage())); }
                catch (Exception ignored) {}
            }
        } finally {
            closeSocket(socket);
            synchronized (this) {
                sockets.remove(socket);
                if (connected.get(memberId) == socket) connected.remove(memberId);
            }
            listener.changed();
        }
    }

    private static void closeSocket(Socket socket) {
        if (socket != null) try { socket.close(); } catch (IOException ignored) {}
    }

    @Override public synchronized void close() {
        if (closed) return;
        closed = true;
        try { server.close(); } catch (IOException ignored) {}
        discovery.close();
        for (Pairing request : pending.values()) request.decision.complete(false);
        for (Socket socket : sockets) closeSocket(socket);
        workers.shutdownNow();
    }
}
