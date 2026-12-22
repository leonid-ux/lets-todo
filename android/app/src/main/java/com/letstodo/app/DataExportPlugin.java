package com.letstodo.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

@CapacitorPlugin(name = "DataExport")
public final class DataExportPlugin extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        String kind = call.getString("kind");
        if (!("tasks".equals(kind) || "statistics".equals(kind) || "backup".equals(kind) || "recovery".equals(kind)) || call.getString("json") == null) {
            call.reject("Нет данных для выгрузки");
            return;
        }

        String date = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date());
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, "lets-todo-" + kind + "-" + date + ".json");
        try {
            startActivityForResult(call, intent, "saveResult");
        } catch (ActivityNotFoundException error) {
            call.reject("Системный выбор файла недоступен", error);
        }
    }

    @ActivityCallback
    private void saveResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_CANCELED) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }

        Intent data = result.getData();
        Uri destination = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || destination == null) {
            call.reject("Не выбрано место сохранения файла");
            return;
        }

        getBridge().execute(() -> {
            try {
                try (OutputStream output = getContext().getContentResolver().openOutputStream(destination, "wt")) {
                    if (output == null) throw new IOException("Документ недоступен");
                    output.write(call.getString("json").getBytes(StandardCharsets.UTF_8));
                }
                call.resolve(new JSObject().put("saved", true));
            } catch (IOException | SecurityException error) {
                call.reject("Не удалось записать JSON", error);
            }
        });
    }
}
