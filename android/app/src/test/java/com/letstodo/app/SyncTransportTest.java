package com.letstodo.app;

import static org.junit.Assert.*;
import org.junit.Test;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

public class SyncTransportTest {
    @Test public void desktopPairExchangeAndReconnect() throws Exception {
        File root = new File(System.getProperty("user.dir"));
        while (root != null && !new File(root, "sync-service.cjs").isFile()) root = root.getParentFile();
        assertNotNull("Repository root", root);
        Process server = new ProcessBuilder("node", new File(root, "scripts/sync-native-fixture.cjs").getPath()).directory(root).redirectError(ProcessBuilder.Redirect.INHERIT).start();
        try (BufferedReader output = new BufferedReader(new InputStreamReader(server.getInputStream(), StandardCharsets.UTF_8)); SyncTransport client = new SyncTransport("test-android", SyncCrypto.random(32))) {
            JSONObject offer = new JSONObject(output.readLine());
            // Wrong code must be rejected before pairing.
            try { client.beginPair(offer, "invalid", "Android Test"); fail("Wrong code accepted"); } catch (IOException expected) { assertTrue(expected.getMessage().contains("код")); }
            String verification = client.beginPair(offer, offer.getString("code"), "Android Test");
            assertEquals(new JSONObject(output.readLine()).getString("verificationCode"), verification);
            client.finishPair();
            JSONObject record = new JSONObject().put("value", new JSONObject().put("id", "phone-task").put("title", "Задача с телефона 📱").put("completed", false)).put("deleted", false).put("modifiedAt", System.currentTimeMillis()).put("revision", new JSONObject().put("counter", 10).put("deviceId", "test-android"));
            JSONObject snapshot = new JSONObject().put("version", 1).put("deviceId", "test-android").put("collections", new JSONObject().put("tasks", new JSONObject().put("phone-task", record)));
            JSONObject result = client.exchange(snapshot);
            assertEquals("Задача с телефона 📱", result.getJSONObject("collections").getJSONObject("tasks").getJSONObject("phone-task").getJSONObject("value").getString("title"));
            assertEquals("Задача с компьютера 📝", result.getJSONObject("collections").getJSONObject("tasks").getJSONObject("desktop-task").getJSONObject("value").getString("title"));
            client.close(); client.reconnect(offer);
            JSONObject tasks = result.getJSONObject("collections").getJSONObject("tasks");
            JSONObject updated = tasks.getJSONObject("desktop-task");
            updated.getJSONObject("value").put("completed", true);
            updated.getJSONObject("revision").put("counter", 100).put("deviceId", "test-android");
            JSONObject deleted = tasks.getJSONObject("phone-task"); deleted.put("deleted", true); deleted.remove("value"); deleted.getJSONObject("revision").put("counter", 101);
            result = client.exchange(result);
            assertTrue(result.getJSONObject("collections").getJSONObject("tasks").getJSONObject("desktop-task").getJSONObject("value").getBoolean("completed"));
            assertTrue(result.getJSONObject("collections").getJSONObject("tasks").getJSONObject("phone-task").getBoolean("deleted"));
            client.unpair();
            assertFalse(client.connected());
            try {
                client.reconnect(offer);
                fail("A device removed from the desktop must pair again before connecting");
            } catch (IOException expected) {
                assertFalse(client.connected());
            }
        } finally { server.destroyForcibly(); server.waitFor(); }
    }
    @Test public void rejectsTamperedEncryptedFrames() throws Exception {
        byte[] key = SyncCrypto.random(32);
        JSONObject encrypted = SyncCrypto.encrypt(key, new JSONObject().put("hello", "Мир"));
        assertEquals("Мир", SyncCrypto.decrypt(key, encrypted).getString("hello"));
        byte[] tag = SyncCrypto.decode(encrypted.getString("tag")); tag[0] ^= 1;
        encrypted.put("tag", SyncCrypto.b64(tag));
        try { SyncCrypto.decrypt(key, encrypted); fail("Tampering accepted"); } catch (javax.crypto.AEADBadTagException expected) {}
    }
}
