package com.letstodo.app;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.bouncycastle.crypto.params.X25519PrivateKeyParameters;
import org.bouncycastle.crypto.params.X25519PublicKeyParameters;
import org.bouncycastle.util.encoders.Base64;
import org.bouncycastle.util.encoders.Hex;
import org.json.JSONObject;

final class SyncCrypto {
    static final SecureRandom RANDOM = new SecureRandom();
    static final byte[] SPKI = Hex.decode("302a300506032b656e032100");
    static byte[] utf8(String value) { return value.getBytes(StandardCharsets.UTF_8); }
    static String b64(byte[] value) { return Base64.toBase64String(value).replace('+', '-').replace('/', '_').replace("=", ""); }
    static byte[] decode(String value) { String s = value.replace('-', '+').replace('_', '/'); return Base64.decode(s + "===".substring(0, (4 - s.length() % 4) % 4)); }
    static byte[] random(int size) { byte[] bytes = new byte[size]; RANDOM.nextBytes(bytes); return bytes; }
    static byte[] join(byte[] a, byte[] b) { byte[] result = Arrays.copyOf(a, a.length + b.length); System.arraycopy(b, 0, result, a.length, b.length); return result; }
    static byte[] hash(byte[] bytes) throws Exception { return MessageDigest.getInstance("SHA-256").digest(bytes); }
    static byte[] hmac(byte[] key, byte[] bytes) throws Exception { Mac mac = Mac.getInstance("HmacSHA256"); mac.init(new SecretKeySpec(key, "HmacSHA256")); return mac.doFinal(bytes); }
    static byte[] derive(byte[] secret, byte[] salt) throws Exception { return hmac(hmac(salt, secret), join(utf8("lets-todo/session/v1"), new byte[]{1})); }
    static String publicKey(byte[] privateKey) { return b64(join(SPKI, new X25519PrivateKeyParameters(privateKey, 0).generatePublicKey().getEncoded())); }
    static byte[] secret(byte[] privateKey, String serverKey) {
        byte[] der = decode(serverKey);
        if (der.length != 44 || !Arrays.equals(SPKI, Arrays.copyOf(der, SPKI.length))) throw new IllegalArgumentException("Некорректный ключ компьютера");
        byte[] secret = new byte[32];
        new X25519PrivateKeyParameters(privateKey, 0).generateSecret(new X25519PublicKeyParameters(der, SPKI.length), secret, 0);
        return secret;
    }
    static JSONObject encrypt(byte[] key, JSONObject payload) throws Exception {
        byte[] iv = random(12);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
        byte[] encrypted = cipher.doFinal(utf8(payload.toString()));
        return new JSONObject().put("type", "secure").put("iv", b64(iv)).put("data", b64(Arrays.copyOf(encrypted, encrypted.length - 16))).put("tag", b64(Arrays.copyOfRange(encrypted, encrypted.length - 16, encrypted.length)));
    }
    static JSONObject decrypt(byte[] key, JSONObject frame) throws Exception {
        if (!"secure".equals(frame.optString("type"))) throw new IllegalArgumentException(frame.optString("message", "Ожидался защищённый ответ"));
        byte[] iv = decode(frame.getString("iv")), tag = decode(frame.getString("tag"));
        if (iv.length != 12 || tag.length != 16) throw new IllegalArgumentException("Некорректный защищённый пакет");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
        return new JSONObject(new String(cipher.doFinal(join(decode(frame.getString("data")), tag)), StandardCharsets.UTF_8));
    }
}
