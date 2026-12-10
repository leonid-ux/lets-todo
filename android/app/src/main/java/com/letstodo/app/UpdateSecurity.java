package com.letstodo.app;

import java.io.*;
import java.security.MessageDigest;
import java.util.*;

final class UpdateSecurity {
    static String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream input = new FileInputStream(file)) { byte[] buffer = new byte[65536]; int count; while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count); }
        StringBuilder text = new StringBuilder(); for (byte value : digest.digest()) text.append(String.format(Locale.US, "%02x", value & 255)); return text.toString();
    }
    static boolean sameSigners(byte[][] installed, byte[][] downloaded) {
        if (installed.length == 0 || installed.length != downloaded.length) return false;
        Set<String> a = new HashSet<>(), b = new HashSet<>();
        for (byte[] bytes : installed) a.add(SyncCrypto.b64(bytes)); for (byte[] bytes : downloaded) b.add(SyncCrypto.b64(bytes)); return a.equals(b);
    }
}
