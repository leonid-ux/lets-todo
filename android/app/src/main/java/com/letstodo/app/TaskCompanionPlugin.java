package com.letstodo.app;

import android.Manifest;
import android.appwidget.AppWidgetManager;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.util.concurrent.*;
import org.json.*;

@CapacitorPlugin(name = "TaskCompanion", permissions = { @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS}) })
public class TaskCompanionPlugin extends Plugin {
    private static java.lang.ref.WeakReference<TaskCompanionPlugin> active = new java.lang.ref.WeakReference<>(null);
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    @Override public void load() { active = new java.lang.ref.WeakReference<>(this); TaskNotifications.channels(getContext()); }
    static void signalTaskChange() { TaskCompanionPlugin plugin = active.get(); if (plugin != null) plugin.getActivity().runOnUiThread(() -> plugin.notifyListeners("tasksChanged", new JSObject())); }
    @PluginMethod public void publish(PluginCall call) {
        worker.execute(() -> { try {
            JSArray tasks = call.getArray("tasks", new JSArray());
            JSONArray previous = TaskStore.tasks(getContext());
            if (TaskStore.publish(getContext(), tasks)) { TaskNotifications.reconcile(getContext(), previous, tasks); TaskWidgetProvider.updateAll(getContext()); TaskNotifications.schedule(getContext()); }
            if (call.getData().has("habits") && HabitWidgetStore.publish(getContext(), call.getArray("habits", new JSArray()))) HabitWidgetProvider.updateAll(getContext());
            call.resolve();
        } catch (Exception ex) { call.reject(ex.getMessage(), ex); } });
    }
    @PluginMethod public void pending(PluginCall call) { JSObject value = new JSObject(); value.put("actions", TaskStore.array(getContext(), "pending")); value.put("habitActions", HabitWidgetStore.pending(getContext())); call.resolve(value); }
    @PluginMethod public void acknowledge(PluginCall call) {
        JSArray taskIds = call.getArray("ids", new JSArray());
        JSArray habitIds = call.getArray("habitIds", new JSArray());
        if (taskIds.length() > 0) { TaskStore.acknowledge(getContext(), taskIds); TaskWidgetProvider.updateAll(getContext()); }
        if (habitIds.length() > 0) { HabitWidgetStore.acknowledge(getContext(), habitIds); HabitWidgetProvider.updateAll(getContext()); }
        call.resolve();
    }
    private JSObject preferences() throws Exception {
        SharedPreferences prefs = TaskStore.prefs(getContext());
        return JSObject.fromJSONObject(new JSONObject().put("hapticsEnabled", prefs.getBoolean("hapticsEnabled", true)).put("notificationsEnabled", TaskNotifications.enabled(getContext()) && TaskNotifications.permitted(getContext())).put("overdueSummaryEnabled", prefs.getBoolean("overdueSummaryEnabled", true)).put("syncNotificationsEnabled", prefs.getBoolean("syncNotificationsEnabled", true)).put("remindersSoundEnabled", prefs.getBoolean("remindersSoundEnabled", true)).put("inProgressNotificationEnabled", prefs.getBoolean("inProgressNotificationEnabled", true)).put("dailyDigestEnabled", prefs.getBoolean("dailyDigestEnabled", false)).put("dailyDigestTime", prefs.getString("dailyDigestTime", "21:00")).put("notificationPermission", TaskNotifications.permitted(getContext())).put("exactAlarms", TaskNotifications.exact(getContext())).put("minimizeToTray", false));
    }
    @PluginMethod public void getPreferences(PluginCall call) { try { call.resolve(preferences()); } catch (Exception ex) { call.reject(ex.getMessage(), ex); } }
    @PluginMethod public void haptic(PluginCall call) { getActivity().runOnUiThread(() -> { JSObject result = new JSObject(); result.put("performed", TaskHaptics.feedback(getActivity(), call.getString("type", "light"))); call.resolve(result); }); }
    @PluginMethod public void setPreferences(PluginCall call) {
        if (call.getBoolean("notificationsEnabled", false) && Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) { requestPermissionForAlias("notifications", call, "notificationPermissionResult"); return; }
        applyPreferences(call);
    }
    private void applyPreferences(PluginCall call) {
        try {
            SharedPreferences.Editor edit = TaskStore.prefs(getContext()).edit();
            edit.putBoolean("notificationsEnabled", call.getBoolean("notificationsEnabled", TaskNotifications.enabled(getContext())));
            if (call.getData().has("overdueSummaryEnabled")) edit.putBoolean("overdueSummaryEnabled", call.getBoolean("overdueSummaryEnabled", true));
            if (call.getData().has("syncNotificationsEnabled")) edit.putBoolean("syncNotificationsEnabled", call.getBoolean("syncNotificationsEnabled", true));
            for (String key : new String[]{"remindersSoundEnabled", "inProgressNotificationEnabled", "dailyDigestEnabled", "hapticsEnabled"}) if (call.getData().has(key)) edit.putBoolean(key, call.getBoolean(key, false));
            if (call.getData().has("dailyDigestTime")) {
                String time = call.getString("dailyDigestTime", "21:00"); if (!time.matches("(?:[01][0-9]|2[0-3]):[0-5][0-9]")) throw new Exception("Выберите время итога дня");
                if (!time.equals(TaskStore.prefs(getContext()).getString("dailyDigestTime", "21:00"))) edit.remove("digestAt");
                edit.putString("dailyDigestTime", time);
            }
            edit.commit(); TaskNotifications.schedule(getContext()); call.resolve(preferences());
        } catch (Exception ex) { call.reject(ex.getMessage(), ex); }
    }
    @PermissionCallback private void notificationPermissionResult(PluginCall call) { if ("testNotification".equals(call.getMethodName())) showTest(call); else applyPreferences(call); }
    @PluginMethod public void testNotification(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) { requestPermissionForAlias("notifications", call, "notificationPermissionResult"); return; }
        showTest(call);
    }
    @PluginMethod public void notifyActivity(PluginCall call) { JSObject result = new JSObject(); result.put("shown", TaskNotifications.activity(getContext(), call.getString("title", "Изменения задач"), call.getString("body", ""))); call.resolve(result); }
    private void showTest(PluginCall call) { JSObject result = new JSObject(); int delay = call.getInt("delaySeconds", 0); result.put("shown", delay > 0 ? TaskNotifications.testLater(getContext(), delay) : TaskNotifications.test(getContext())); result.put("scheduled", delay > 0); call.resolve(result); }
    @PluginMethod public void requestExactAlarms(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 31 && !TaskNotifications.exact(getContext())) getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getContext().getPackageName())));
        call.resolve();
    }
    @PluginMethod public void addWidget(PluginCall call) {
        AppWidgetManager manager = AppWidgetManager.getInstance(getContext()); JSObject result = new JSObject();
        boolean supported = Build.VERSION.SDK_INT >= 26 && manager.isRequestPinAppWidgetSupported();
        Class<?> provider = call.getBoolean("habits", false) ? HabitWidgetProvider.class : TaskWidgetProvider.class;
        result.put("supported", supported); if (supported) manager.requestPinAppWidget(new ComponentName(getContext(), provider), null, null);
        call.resolve(result);
    }
    @PluginMethod public void launchAction(PluginCall call) {
        JSObject result = new JSObject();
        Intent intent = getActivity().getIntent();
        String action = intent.getAction();
        String view = switch (action == null ? "" : action) {
            case "com.letstodo.app.OPEN_ADD" -> "add";
            case "com.letstodo.app.OPEN_TASK" -> "task";
            case "com.letstodo.app.OPEN_TASKS" -> "tasks";
            case "com.letstodo.app.OPEN_HABITS" -> "habits";
            case "com.letstodo.app.OPEN_HABIT" -> "habit";
            case "com.letstodo.app.OPEN_TIMER_START" -> "timer-start";
            case "com.letstodo.app.OPEN_TIMER_STOP" -> "timer-stop";
            default -> "none";
        };
        result.put("action", view);
        result.put("taskId", intent.getStringExtra("taskId"));
        intent.setAction(Intent.ACTION_MAIN);
        intent.removeExtra("taskId");
        call.resolve(result);
    }
    @Override protected void handleOnResume() { notifyListeners("resume", new JSObject()); TaskWidgetProvider.updateAll(getContext()); HabitWidgetProvider.updateAll(getContext()); TaskNotifications.schedule(getContext()); }
    @Override protected void handleOnNewIntent(Intent intent) { getActivity().setIntent(intent); notifyListeners("resume", new JSObject()); }
    @Override protected void handleOnDestroy() { worker.shutdownNow(); }
}
