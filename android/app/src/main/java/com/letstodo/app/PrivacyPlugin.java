package com.letstodo.app;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.*;
import org.json.JSONObject;

@CapacitorPlugin(name = "Privacy")
public class PrivacyPlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private SharedPreferences prefs;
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
    @Override protected void handleOnDestroy() { worker.shutdownNow(); }
}
