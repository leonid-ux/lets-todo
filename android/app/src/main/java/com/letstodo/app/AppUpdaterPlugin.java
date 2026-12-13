package com.letstodo.app;

import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private String status = "idle", error = "", reason = "";
    private int progress;
    private AndroidUpdateInfo update;
    private File downloaded;
    private long checkedAt;
    private boolean busy;

    private synchronized JSObject state() throws Exception {
        JSObject result = new JSObject(); result.put("status", status); result.put("progress", progress);
        if (!error.isEmpty()) result.put("error", error); if (!reason.isEmpty()) result.put("reason", reason);
        if (update != null) result.put("info", update.publicInfo()); return result;
    }
    private synchronized void change(String value, String message) {
        status = value; error = "error".equals(value) ? message : ""; reason = "error".equals(value) ? "" : message;
        try { notifyListeners("stateChanged", state()); } catch (Exception ignored) {}
    }
    private PackageInfo installed() throws Exception { return getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0); }
    private static long code(PackageInfo info) { return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode; }
    @PluginMethod public void getAppInfo(PluginCall call) {
        try { PackageInfo installed = installed(); JSObject result = new JSObject(); result.put("version", installed.versionName); result.put("versionCode", code(installed)); result.put("platform", "android"); result.put("isPackaged", true); result.put("debug", BuildConfig.DEBUG); call.resolve(result); }
        catch (Exception ex) { call.reject(ex.getMessage(), ex); }
    }
    @PluginMethod public void getState(PluginCall call) { try { call.resolve(state()); } catch (Exception ex) { call.reject(ex.getMessage(), ex); } }
    private synchronized boolean begin(PluginCall call) {
        if (busy) { try { call.resolve(state()); } catch (Exception ex) { call.reject(ex.getMessage(), ex); } return false; }
        busy = true; return true;
    }
    private synchronized void finish() { busy = false; }
    static boolean allowedHost(URL url) {
        String host = url.getHost().toLowerCase(java.util.Locale.US);
        return "https".equals(url.getProtocol()) && (url.getPort() == -1 || url.getPort() == 443) && url.getUserInfo() == null && (host.equals("github.com") || host.equals("githubusercontent.com") || host.endsWith(".githubusercontent.com"));
    }
    private HttpsURLConnection connect(String address) throws Exception {
        URL url = new URL(address);
        for (int redirect = 0; redirect <= 5; redirect++) {
            if (!allowedHost(url)) throw new IOException("Недопустимый адрес загрузки обновления");
            HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false); connection.setConnectTimeout(15000); connection.setReadTimeout(30000);
            connection.setRequestProperty("User-Agent", "LetsTodo/" + BuildConfig.VERSION_NAME); connection.setRequestProperty("Accept", "application/octet-stream");
            int result = connection.getResponseCode();
            if (result >= 300 && result < 400) { String location = connection.getHeaderField("Location"); connection.disconnect(); if (location == null) throw new IOException("Некорректное перенаправление GitHub"); url = new URL(url, location); continue; }
            if (result == 404) { connection.disconnect(); throw new FileNotFoundException("Android-релиз пока не опубликован на GitHub"); }
            if (result != 200) { connection.disconnect(); throw new IOException("GitHub вернул ошибку " + result); }
            return connection;
        }
        throw new IOException("Слишком много перенаправлений при загрузке");
    }
    private JSONObject manifest() throws Exception {
        String address = "https://github.com/" + BuildConfig.UPDATE_REPOSITORY + "/releases/latest/download/android-update.json";
        HttpsURLConnection connection = connect(address);
        try (InputStream input = connection.getInputStream(); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192]; int count;
            while ((count = input.read(buffer)) != -1) { if (bytes.size() + count > 128 * 1024) throw new IOException("Слишком большой файл описания обновления"); bytes.write(buffer, 0, count); }
            return new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
        } finally { connection.disconnect(); }
    }
    @PluginMethod public void check(PluginCall call) {
        if (!begin(call)) return;
        worker.execute(() -> {
            try {
                change("checking", "");
                AndroidUpdateInfo candidate = new AndroidUpdateInfo(manifest(), BuildConfig.UPDATE_REPOSITORY, getContext().getPackageName());
                checkedAt = System.currentTimeMillis();
                synchronized (this) { update = null; downloaded = null; }
                if (candidate.versionCode <= code(installed())) change("up-to-date", "");
                else if (candidate.minSdk > Build.VERSION.SDK_INT) change("unavailable", "Новой версии требуется Android API " + candidate.minSdk + " или новее");
                else { synchronized (this) { update = candidate; progress = 0; } change("available", ""); }
                call.resolve(state());
            } catch (FileNotFoundException ex) { checkedAt = System.currentTimeMillis(); change("unavailable", ex.getMessage()); try { call.resolve(state()); } catch (Exception ignored) {} }
            catch (Exception ex) { change("error", "Не удалось проверить обновления: " + ex.getMessage()); try { call.resolve(state()); } catch (Exception ignored) {} }
            finally { finish(); }
        });
    }
    private static byte[][] signatures(PackageInfo info) {
        Signature[] signatures = Build.VERSION.SDK_INT >= 28 ? (info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners()) : info.signatures;
        if (signatures == null) return new byte[0][];
        byte[][] bytes = new byte[signatures.length][]; for (int i = 0; i < bytes.length; i++) bytes[i] = signatures[i].toByteArray(); return bytes;
    }
    private void verify(File file, AndroidUpdateInfo info) throws Exception {
        if (!file.isFile() || file.length() != info.size || !UpdateSecurity.sha256(file).equals(info.sha256)) throw new IOException("APK повреждён или не соответствует контрольной сумме");
        PackageManager manager = getContext().getPackageManager(); int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo archive = manager.getPackageArchiveInfo(file.getAbsolutePath(), flags), current = manager.getPackageInfo(getContext().getPackageName(), flags);
        if (archive == null || !getContext().getPackageName().equals(archive.packageName) || code(archive) != info.versionCode || !info.version.equals(archive.versionName) || code(archive) <= code(current)) throw new IOException("APK содержит другую версию или другое приложение");
        if (!UpdateSecurity.sameSigners(signatures(current), signatures(archive))) throw new IOException(BuildConfig.DEBUG ? "Установлена тестовая debug-сборка. Первый переход на release-версию нужно выполнить вручную с переносом данных; после этого обновления будут работать в приложении." : "Подпись APK не совпадает с установленным приложением. Установка остановлена.");
    }
    @PluginMethod public void download(PluginCall call) {
        if (!begin(call)) return;
        worker.execute(() -> {
            File part = null; HttpsURLConnection connection = null;
            try {
                AndroidUpdateInfo info; synchronized (this) { info = update; }
                if (info == null) throw new IOException("Сначала проверьте наличие новой версии");
                File directory = new File(getContext().getCacheDir(), "updates");
                if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Не удалось создать папку загрузки");
                File[] old = directory.listFiles(); if (old != null) for (File file : old) if (file.isFile()) file.delete();
                part = new File(directory, "update.part"); File ready = new File(directory, "update-" + info.versionCode + ".apk");
                synchronized (this) { progress = 0; downloaded = null; } change("downloading", "");
                connection = connect(info.url); long length = connection.getContentLengthLong(); if (length > 0 && length != info.size) throw new IOException("Размер APK не соответствует описанию релиза");
                try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(part)) {
                    byte[] buffer = new byte[65536]; long received = 0; int count, previousProgress = -1;
                    while ((count = input.read(buffer)) != -1) {
                        received += count; if (received > info.size) throw new IOException("APK превышает ожидаемый размер"); output.write(buffer, 0, count);
                        int next = (int) (received * 100 / info.size); if (next != previousProgress) { synchronized (this) { progress = next; } change("downloading", ""); previousProgress = next; }
                    }
                    output.getFD().sync();
                }
                verify(part, info);
                if (!part.renameTo(ready)) throw new IOException("Не удалось сохранить APK");
                synchronized (this) { downloaded = ready; progress = 100; } change("downloaded", ""); call.resolve(state());
            } catch (Exception ex) { if (part != null) part.delete(); change("error", "Не удалось загрузить обновление: " + ex.getMessage()); try { call.resolve(state()); } catch (Exception ignored) {} }
            finally { if (connection != null) connection.disconnect(); finish(); }
        });
    }
    @PluginMethod public void install(PluginCall call) {
        if (!begin(call)) return;
        worker.execute(() -> {
            try {
                AndroidUpdateInfo info; File file; synchronized (this) { info = update; file = downloaded; }
                if (info == null || file == null) throw new IOException("Сначала скачайте обновление");
                verify(file, info);
                getActivity().runOnUiThread(() -> {
                    try {
                        if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
                            change("install-permission", "Разрешите Lets Todo устанавливать обновления, затем вернитесь и нажмите «Установить».");
                            getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName())));
                        } else {
                            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
                            Intent intent = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            change("installing", "Подтвердите установку в системном окне Android."); getActivity().startActivity(intent);
                        }
                        call.resolve(state());
                    } catch (Exception ex) { change("error", "Не удалось открыть установщик: " + ex.getMessage()); try { call.resolve(state()); } catch (Exception ignored) {} }
                    finally { finish(); }
                });
            } catch (Exception ex) { finish(); change("error", ex.getMessage()); try { call.resolve(state()); } catch (Exception ignored) {} }
        });
    }
    @Override protected void handleOnResume() {
        if ("installing".equals(status)) {
            change("downloaded", "");
        } else if ("install-permission".equals(status)) {
            boolean permitted = Build.VERSION.SDK_INT < 26 || getContext().getPackageManager().canRequestPackageInstalls();
            change("downloaded", permitted ? "" : "Чтобы установить обновление, разрешите установку из Lets Todo в настройках Android.");
        }
    }
    @Override protected void handleOnDestroy() { worker.shutdownNow(); }
}
