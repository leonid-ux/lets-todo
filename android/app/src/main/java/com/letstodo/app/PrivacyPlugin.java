package com.letstodo.app;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.*;
import org.json.JSONObject;

@CapacitorPlugin(name = "Privacy")
public class PrivacyPlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private SharedPreferences prefs;
    private boolean authenticating;
    private boolean awaitingCredential;
    private CancellationSignal biometricCancellation;
    @Override public void load() { prefs = getContext().getSharedPreferences("privacy", Context.MODE_PRIVATE); }
    private interface Operation { JSONObject apply(PinProtection protection) throws Exception; }
    private void run(PluginCall call, Operation operation) {
        worker.execute(() -> {
            try {
                PinProtection protection = new PinProtection(new JSONObject(prefs.getString("config", "{}")));
                JSONObject result = operation.apply(protection);
                if (!prefs.edit().putString("config", protection.config.toString()).commit()) throw new Exception("Не удалось сохранить PIN. Проверьте свободное место на устройстве.");
                call.resolve(JSObject.fromJSONObject(result));
            } catch (Exception ex) { call.reject("Не удалось выполнить действие с PIN: " + ex.getMessage(), ex); }
        });
    }
    @PluginMethod public void get(PluginCall call) { run(call, PinProtection::status); }
    @PluginMethod public void setPin(PluginCall call) { run(call, protection -> protection.setPin(call.getString("pin", ""))); }
    @PluginMethod public void verify(PluginCall call) { run(call, protection -> protection.verify(call.getString("pin", ""), System.currentTimeMillis())); }
    @PluginMethod public void setEnabled(PluginCall call) { run(call, protection -> protection.setEnabled(call.getBoolean("enabled", true))); }

    @PluginMethod public void getDeviceProtection(PluginCall call) {
        KeyguardManager keyguard = getContext().getSystemService(KeyguardManager.class);
        JSObject result = new JSObject();
        result.put("available", keyguard != null && keyguard.isDeviceSecure());
        result.put("app", prefs.getBoolean("device-app", false));
        result.put("private", prefs.getBoolean("device-private", false));
        call.resolve(result);
    }

    @PluginMethod public void authenticateDevice(PluginCall call) {
        String scope = call.getString("scope", "");
        if (!"app".equals(scope) && !"private".equals(scope)) {
            call.reject("Неизвестный режим защиты");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (authenticating) {
                call.reject("Подтверждение уже открыто");
                return;
            }
            KeyguardManager keyguard = getContext().getSystemService(KeyguardManager.class);
            if (keyguard == null || !keyguard.isDeviceSecure()) {
                finishDeviceAuthentication(call, false, "Установите PIN, пароль или графический ключ в настройках Android.");
                return;
            }
            authenticating = true;
            String title = "app".equals(scope) ? "Открыть Lets Todo" : "Открыть личные записи";
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) showBiometricPrompt(call, keyguard, title);
                else showDeviceCredential(call, keyguard, title);
            } catch (RuntimeException error) {
                finishDeviceAuthentication(call, false, "Не удалось открыть системное подтверждение.");
            }
        });
    }

    @android.annotation.TargetApi(Build.VERSION_CODES.P)
    private void showBiometricPrompt(PluginCall call, KeyguardManager keyguard, String title) {
        Executor executor = ContextCompat.getMainExecutor(getContext());
        BiometricPrompt.Builder prompt = new BiometricPrompt.Builder(getActivity()).setTitle(title);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            prompt.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.DEVICE_CREDENTIAL);
        } else {
            prompt.setNegativeButton("Код телефона", executor, (dialog, action) -> showDeviceCredential(call, keyguard, title));
        }
        biometricCancellation = new CancellationSignal();
        prompt.build().authenticate(biometricCancellation, executor, new BiometricPrompt.AuthenticationCallback() {
            @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                finishDeviceAuthentication(call, true, "");
            }
            @Override public void onAuthenticationError(int code, CharSequence error) {
                if (awaitingCredential) return;
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R && code != BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED && code != BiometricPrompt.BIOMETRIC_ERROR_CANCELED) {
                    showDeviceCredential(call, keyguard, title);
                    return;
                }
                finishDeviceAuthentication(call, false, error.toString());
            }
        });
    }

    @SuppressWarnings("deprecation")
    private void showDeviceCredential(PluginCall call, KeyguardManager keyguard, String title) {
        try {
            Intent intent = keyguard.createConfirmDeviceCredentialIntent(title, null);
            if (intent != null) {
                awaitingCredential = true;
                startActivityForResult(call, intent, "credentialResult");
                return;
            }
        } catch (RuntimeException ignored) {
            // Some devices provide no activity for confirming a screen credential.
        }
        finishDeviceAuthentication(call, false, "Не удалось запросить код телефона.");
    }

    @ActivityCallback private void credentialResult(PluginCall call, ActivityResult result) {
        if (call != null) finishDeviceAuthentication(call, result.getResultCode() == Activity.RESULT_OK, "");
    }

    private void finishDeviceAuthentication(PluginCall call, boolean ok, String message) {
        authenticating = false;
        awaitingCredential = false;
        biometricCancellation = null;
        if (ok && call.hasOption("enabled")) {
            if (!prefs.edit().putBoolean("device-" + call.getString("scope"), call.getBoolean("enabled", false)).commit()) {
                ok = false;
                message = "Не удалось сохранить настройку защиты.";
            }
        }
        JSObject result = new JSObject();
        result.put("ok", ok);
        result.put("message", message);
        call.resolve(result);
    }

    @Override protected void handleOnDestroy() {
        if (biometricCancellation != null) biometricCancellation.cancel();
        worker.shutdownNow();
    }
}
