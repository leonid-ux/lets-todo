package com.letstodo.app;

import java.net.URI;
import org.json.JSONObject;

/** Strictly describes one stable release in this application's GitHub repository. */
final class AndroidUpdateInfo {
    static final long MAX_APK_BYTES = 256L * 1024 * 1024;
    final String version, url, sha256, releaseNotes, applicationId;
    final long versionCode, size;
    final int minSdk;
    AndroidUpdateInfo(JSONObject value, String repository, String expectedPackage) throws Exception {
        if (value.getInt("schemaVersion") != 1) throw new IllegalArgumentException("Неподдерживаемый формат обновления");
        applicationId = value.getString("applicationId");
        if (!expectedPackage.equals(applicationId)) throw new IllegalArgumentException("Обновление предназначено для другого приложения");
        version = value.getString("version");
        if (!version.matches("[0-9]+\\.[0-9]+\\.[0-9]+")) throw new IllegalArgumentException("Некорректная версия обновления");
        versionCode = value.getLong("versionCode"); size = value.getLong("size"); minSdk = value.getInt("minSdk");
        if (versionCode < 1 || versionCode > 2100000000L || size < 1 || size > MAX_APK_BYTES || minSdk < 1) throw new IllegalArgumentException("Некорректные параметры APK");
        sha256 = value.getString("sha256").toLowerCase(java.util.Locale.US);
        if (!sha256.matches("[a-f0-9]{64}")) throw new IllegalArgumentException("Отсутствует контрольная сумма APK");
        url = value.getString("url"); URI uri = new URI(url);
        String path = "/" + repository + "/releases/download/v" + version + "/Lets-Todo-" + version + "-android.apk";
        if (!"https".equals(uri.getScheme()) || !"github.com".equals(uri.getHost()) || uri.getPort() != -1 || uri.getUserInfo() != null || uri.getQuery() != null || uri.getFragment() != null || !path.equals(uri.getRawPath())) throw new IllegalArgumentException("Недопустимый адрес APK");
        releaseNotes = value.optString("releaseNotes", "");
        if (releaseNotes.length() > 40000) throw new IllegalArgumentException("Слишком большое описание обновления");
    }
    JSONObject publicInfo() throws Exception { return new JSONObject().put("version", version).put("versionCode", versionCode).put("releaseNotes", releaseNotes); }
}
