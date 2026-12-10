package com.letstodo.app;

import java.security.MessageDigest;
import org.bouncycastle.crypto.PBEParametersGenerator;
import org.bouncycastle.crypto.digests.SHA256Digest;
import org.bouncycastle.crypto.generators.PKCS5S2ParametersGenerator;
import org.bouncycastle.crypto.params.KeyParameter;
import org.json.JSONObject;

/** Local PIN policy. Only a salted PBKDF2 hash is persisted; the PIN is never stored. */
final class PinProtection {
    final JSONObject config;
    PinProtection(JSONObject config) { this.config = config; }
    JSONObject status() throws Exception { return new JSONObject().put("hasPin", config.has("hash") && config.has("salt")).put("enabled", config.optBoolean("enabled", true)); }
    static byte[] hash(String pin, byte[] salt) {
        PKCS5S2ParametersGenerator generator = new PKCS5S2ParametersGenerator(new SHA256Digest());
        generator.init(PBEParametersGenerator.PKCS5PasswordToUTF8Bytes(pin.toCharArray()), salt, 120000);
        return ((KeyParameter) generator.generateDerivedParameters(256)).getKey();
    }
    JSONObject setPin(String pin) throws Exception {
        if (pin == null || !pin.matches("[0-9]{4,6}")) return new JSONObject().put("ok", false).put("error", "PIN должен содержать 4–6 цифр.");
        byte[] salt = SyncCrypto.random(16);
        config.put("salt", SyncCrypto.b64(salt)).put("hash", SyncCrypto.b64(hash(pin, salt))).put("enabled", true).put("attempts", 0).put("lockedUntil", 0);
        return status().put("ok", true);
    }
    JSONObject verify(String pin, long now) throws Exception {
        long locked = config.optLong("lockedUntil");
        if (locked > now) return new JSONObject().put("ok", false).put("retryAfter", (locked - now + 999) / 1000);
        boolean ok = pin != null && pin.matches("[0-9]{4,6}") && config.has("hash") && MessageDigest.isEqual(SyncCrypto.decode(config.getString("hash")), hash(pin, SyncCrypto.decode(config.getString("salt"))));
        if (ok) { config.put("attempts", 0).put("lockedUntil", 0); return new JSONObject().put("ok", true); }
        int attempts = (locked > 0 ? 0 : config.optInt("attempts")) + 1;
        config.put("attempts", attempts).put("lockedUntil", 0);
        if (attempts >= 5) { config.put("attempts", 0).put("lockedUntil", now + 30000); return new JSONObject().put("ok", false).put("retryAfter", 30); }
        return new JSONObject().put("ok", false).put("attemptsLeft", 5 - attempts);
    }
    JSONObject setEnabled(boolean enabled) throws Exception {
        if (!config.has("hash")) return new JSONObject().put("ok", false);
        config.put("enabled", enabled); return status().put("ok", true);
    }
}
