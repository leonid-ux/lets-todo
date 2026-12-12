package com.letstodo.app;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.util.*;
import org.json.*;

final class TaskNotifications {
    static final String REMINDER = "com.letstodo.app.TASK_REMINDER", DAY = "com.letstodo.app.DAY_ROLLOVER", DIGEST = "com.letstodo.app.DAILY_DIGEST", TEST = "com.letstodo.app.NOTIFICATION_TEST";
    static final String CHANNEL = "task-reminders-v1", QUIET = "task-reminders-silent-v1", SUMMARY = "overdue-summary-v1", ACTIVITY = "task-activity-v2", WORK = "task-in-progress-v1", DIGEST_CHANNEL = "daily-digest-v1";
    static boolean permitted(Context context) { return (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) && NotificationManagerCompat.from(context).areNotificationsEnabled(); }
    static void channels(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel reminders = new NotificationChannel(CHANNEL, "Напоминания о задачах", NotificationManager.IMPORTANCE_HIGH); reminders.setDescription("Напоминания о времени начала задач");
        NotificationChannel summary = new NotificationChannel(SUMMARY, "Просроченные задачи", NotificationManager.IMPORTANCE_LOW); summary.setDescription("Закреплённая сводка просроченных задач"); summary.setSound(null, null);
        manager.createNotificationChannel(reminders); manager.createNotificationChannel(summary);
        String[] ids = {QUIET, ACTIVITY, WORK, DIGEST_CHANNEL};
        String[] names = {"Тихие напоминания", "Изменения задач на других устройствах", "Задача в работе", "Итог дня"};
        for (int i = 0; i < ids.length; i++) { NotificationChannel channel = new NotificationChannel(ids[i], names[i], NotificationManager.IMPORTANCE_LOW); channel.setSound(null, null); manager.createNotificationChannel(channel); }
    }
    static boolean enabled(Context context) { return TaskStore.prefs(context).getBoolean("notificationsEnabled", true); }
    static boolean exact(Context context) { return Build.VERSION.SDK_INT < 31 || context.getSystemService(AlarmManager.class).canScheduleExactAlarms(); }
    static NotificationCompat.Builder builder(Context context, String channel) {
        return new NotificationCompat.Builder(context, channel).setSmallIcon(R.drawable.ic_notification).setColor(0xFFF04444).setContentIntent(TaskWidgetProvider.open(context, "TASKS")).setVisibility(NotificationCompat.VISIBILITY_PRIVATE);
    }
    static boolean test(Context context) {
        channels(context); if (!permitted(context)) return false;
        NotificationManagerCompat.from(context).notify("test", 10, builder(context, CHANNEL).setContentTitle("Lets Todo — проверка").setContentText("Уведомления работают. Напоминания о задачах появятся здесь.").setAutoCancel(true).setPriority(NotificationCompat.PRIORITY_HIGH).build()); return true;
    }
    static boolean testLater(Context context, int seconds) {
        if (!permitted(context)) return false;
        PendingIntent intent = PendingIntent.getBroadcast(context, 3, new Intent(context, TaskReminderReceiver.class).setAction(TEST), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        AlarmManager alarms = context.getSystemService(AlarmManager.class); long at = System.currentTimeMillis() + Math.max(1, Math.min(30, seconds)) * 1000L;
        try { if (exact(context)) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent); else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent); }
        catch (SecurityException ignored) { alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent); }
        return true;
    }
    static boolean activity(Context context, String title, String body) {
        if (!enabled(context) || !permitted(context) || !TaskStore.prefs(context).getBoolean("syncNotificationsEnabled", true)) return false;
        channels(context);
        NotificationManagerCompat.from(context).notify("task-activity", 12, builder(context, ACTIVITY).setContentTitle(title).setContentText(body).setStyle(new NotificationCompat.BigTextStyle().bigText(body)).setGroup("task-activity").setSilent(true).setOnlyAlertOnce(true).setAutoCancel(true).build()); return true;
    }
    static PendingIntent action(Context context, String action, String id, String signature) {
        Intent intent = new Intent(context, TaskActionReceiver.class).setAction(action).setData(Uri.parse("letstodo://notification/" + action + "/" + Uri.encode(id) + "/" + Uri.encode(signature))).putExtra("taskId", id);
        intent.putExtra("signature", signature);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static NotificationCompat.Builder taskBuilder(Context context, JSONObject task, String channel, boolean snooze) {
        String id = task.optString("id");
        NotificationCompat.Builder builder = builder(context, channel).setContentIntent(TaskWidgetProvider.open(context, "TASK", id));
        if (TaskPlan.canComplete(task)) builder.addAction(R.drawable.ic_notification, "Выполнено", action(context, TaskActionReceiver.COMPLETE, id, TaskPlan.signature(task)));
        if (snooze) builder.addAction(R.drawable.ic_notification, "Через 15 минут", action(context, TaskActionReceiver.SNOOZE, id, TaskPlan.signature(task)));
        return builder.addAction(R.drawable.ic_notification, "Открыть", TaskWidgetProvider.open(context, "TASK", id));
    }
    static void updateWork(Context context) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        String previousId = TaskStore.prefs(context).getString("workTask", "");
        if (!enabled(context) || !permitted(context) || !TaskStore.prefs(context).getBoolean("inProgressNotificationEnabled", true)) { manager.cancel("work", 14); TaskStore.prefs(context).edit().remove("workTask").apply(); return; }
        Set<String> pending = TaskStore.pendingIds(context); JSONArray tasks = TaskStore.tasks(context); JSONObject current = null, previous = null; int count = 0;
        for (int i = 0; i < tasks.length(); i++) { JSONObject task = tasks.optJSONObject(i); if (task == null) continue;
            if (previousId.equals(task.optString("id"))) previous = task;
            if (TaskPlan.active(task) && task.optLong("startedAt") > 0 && !pending.contains(task.optString("id"))) { count++; if (current == null || task.optLong("startedAt") > current.optLong("startedAt")) current = task; }
        }
        if (current != null) {
            manager.notify("work", 14, taskBuilder(context, current, WORK, false).setContentTitle(count > 1 ? "В работе задач: " + count : "Задача в работе").setContentText(current.optString("title")).setOngoing(true).setSilent(true).setOnlyAlertOnce(true).setShowWhen(false).build());
            TaskStore.prefs(context).edit().putString("workTask", current.optString("id")).apply();
            TaskStore.prefs(context).edit().putInt("workCompletionCount", current.optJSONArray("completionHistory") == null ? 0 : current.optJSONArray("completionHistory").length()).apply();
        } else if (!previousId.isEmpty()) {
            boolean repeated = previous != null && previous.optJSONArray("completionHistory") != null && previous.optJSONArray("completionHistory").length() > TaskStore.prefs(context).getInt("workCompletionCount", 0);
            if (previous != null && (previous.optBoolean("completed") || pending.contains(previousId) || repeated)) manager.notify("work", 14, builder(context, WORK).setContentTitle("Задача выполнена ✓").setContentText(previous.optString("title")).setSilent(true).setAutoCancel(true).setTimeoutAfter(10000).build());
            else manager.cancel("work", 14);
            TaskStore.prefs(context).edit().remove("workTask").apply();
        }
    }
    static void digest(Context context) {
        if (!enabled(context) || !permitted(context) || !TaskStore.prefs(context).getBoolean("dailyDigestEnabled", false)) return;
        String today = TaskPlan.today(); if (today.equals(TaskStore.prefs(context).getString("lastDigest", ""))) return;
        JSONArray tasks = TaskStore.tasks(context); int done = TaskPlan.completedToday(tasks, today), remaining = TaskPlan.visible(tasks, TaskStore.pendingIds(context), today, false).size();
        NotificationManagerCompat.from(context).notify("digest", 13, builder(context, DIGEST_CHANNEL).setContentTitle("Итог дня: " + done + " из " + (done + remaining)).setContentText("Выполнено задач: " + done + ". Осталось: " + remaining + ".").setSilent(true).setAutoCancel(true).build());
        TaskStore.prefs(context).edit().putString("lastDigest", today).apply();
    }
    static void updateOverdue(Context context) {
        channels(context); NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        List<JSONObject> tasks = TaskPlan.visible(TaskStore.tasks(context), TaskStore.pendingIds(context), TaskPlan.today(), true);
        if (!enabled(context) || !permitted(context) || !TaskStore.prefs(context).getBoolean("overdueSummaryEnabled", true) || tasks.isEmpty()) { manager.cancel("overdue", 11); return; }
        String title = "Просроченные задачи: " + tasks.size();
        NotificationCompat.InboxStyle style = new NotificationCompat.InboxStyle().setBigContentTitle(title);
        for (int i = 0; i < Math.min(tasks.size(), 5); i++) style.addLine(tasks.get(i).optString("title"));
        if (tasks.size() > 5) style.setSummaryText("Ещё задач: " + (tasks.size() - 5));
        manager.notify("overdue", 11, builder(context, SUMMARY).setContentTitle(title).setContentText(tasks.get(0).optString("title")).setStyle(style).addAction(R.drawable.ic_notification, "Открыть задачи", TaskWidgetProvider.open(context, "TASKS")).setOngoing(true).setOnlyAlertOnce(true).setSilent(true).setShowWhen(false).build());
    }
    static PendingIntent alarm(Context context, String id) {
        Intent intent = new Intent(context, TaskReminderReceiver.class).setAction(REMINDER).setData(Uri.parse("letstodo://reminder/" + Uri.encode(id))).putExtra("taskId", id);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static synchronized void schedule(Context context) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        JSONArray old = TaskStore.array(context, "scheduled"); for (int i = 0; i < old.length(); i++) alarms.cancel(alarm(context, old.optString(i)));
        JSONArray scheduled = new JSONArray(), tasks = TaskStore.tasks(context); Set<String> pending = TaskStore.pendingIds(context);
        long now = System.currentTimeMillis();
        if (enabled(context)) for (int i = 0; i < tasks.length(); i++) {
            JSONObject task = tasks.optJSONObject(i); if (task == null || pending.contains(task.optString("id"))) continue;
            String id = task.optString("id");
            long at = TaskStore.prefs(context).getString("snoozeSignature:" + id, "").equals(TaskPlan.signature(task)) ? TaskStore.prefs(context).getLong("snoozeAt:" + id, 0) : 0;
            boolean snoozed = at > 0;
            if (!snoozed) at = TaskPlan.reminderAt(task);
            if (!TaskPlan.active(task) || (!snoozed && TaskPlan.signature(task).equals(TaskStore.prefs(context).getString("fired:" + id, "")))) continue;
            if (at <= now) {
                boolean wasScheduled = false; for (int j = 0; j < old.length(); j++) if (id.equals(old.optString(j))) wasScheduled = true;
                if (at <= 0 || !wasScheduled || now - at > 60 * 60 * 1000) continue;
                at = now + 1000;
            }
            PendingIntent intent = alarm(context, id);
            try { if (exact(context)) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent); else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent); scheduled.put(id); }
            catch (SecurityException ignored) { alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent); scheduled.put(id); }
        }
        TaskStore.prefs(context).edit().putString("scheduled", scheduled.toString()).apply();
        if (!enabled(context)) { NotificationManagerCompat manager = NotificationManagerCompat.from(context); for (int i = 0; i < tasks.length(); i++) { JSONObject task = tasks.optJSONObject(i); if (task != null) manager.cancel(task.optString("id"), 1); } manager.cancel("task-activity", 12); }
        if (!enabled(context) || !TaskStore.prefs(context).getBoolean("dailyDigestEnabled", false)) NotificationManagerCompat.from(context).cancel("digest", 13);
        Calendar midnight = Calendar.getInstance(); midnight.add(Calendar.DAY_OF_YEAR, 1); midnight.set(Calendar.HOUR_OF_DAY, 0); midnight.set(Calendar.MINUTE, 1); midnight.set(Calendar.SECOND, 0); midnight.set(Calendar.MILLISECOND, 0);
        PendingIntent day = PendingIntent.getBroadcast(context, 1, new Intent(context, TaskReminderReceiver.class).setAction(DAY), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, midnight.getTimeInMillis(), day);
        PendingIntent digest = PendingIntent.getBroadcast(context, 2, new Intent(context, TaskReminderReceiver.class).setAction(DIGEST), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        alarms.cancel(digest);
        if (enabled(context) && TaskStore.prefs(context).getBoolean("dailyDigestEnabled", false)) {
            long previous = TaskStore.prefs(context).getLong("digestAt", 0); if (previous > 0 && previous <= now && now - previous < 60 * 60 * 1000) digest(context);
            long at = TaskPlan.nextDigest(TaskStore.prefs(context).getString("dailyDigestTime", "21:00"), now);
            TaskStore.prefs(context).edit().putLong("digestAt", at).apply();
            try { if (exact(context)) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, digest); else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, digest); }
            catch (SecurityException ignored) { alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, digest); }
        }
        updateOverdue(context);
        updateWork(context);
    }
    static boolean matchesTask(Context context, String id, String signature) {
        if (signature == null) return false;
        JSONArray tasks = TaskStore.tasks(context); for (int i = 0; i < tasks.length(); i++) { JSONObject task = tasks.optJSONObject(i); if (task != null && id.equals(task.optString("id"))) return TaskPlan.active(task) && signature.equals(TaskPlan.signature(task)); }
        return false;
    }
    static void reconcile(Context context, JSONArray before, JSONArray after) {
        Map<String, JSONObject> current = new HashMap<>(); for (int i = 0; i < after.length(); i++) { JSONObject task = after.optJSONObject(i); if (task != null) current.put(task.optString("id"), task); }
        for (int i = 0; i < before.length(); i++) { JSONObject task = before.optJSONObject(i); if (task == null) continue; String id = task.optString("id"); JSONObject next = current.get(id);
            if (next == null || !TaskPlan.active(next) || !TaskPlan.signature(task).equals(TaskPlan.signature(next))) cancelTask(context, id);
        }
    }
    static void cancelTask(Context context, String id) {
        NotificationManagerCompat.from(context).cancel(id, 1);
        context.getSystemService(AlarmManager.class).cancel(alarm(context, id));
        TaskStore.prefs(context).edit().remove("snoozeAt:" + id).remove("snoozeSignature:" + id).apply();
    }
    static void snooze(Context context, String id) {
        JSONArray tasks = TaskStore.tasks(context);
        for (int i = 0; i < tasks.length(); i++) { JSONObject task = tasks.optJSONObject(i); if (task != null && id.equals(task.optString("id")) && TaskPlan.active(task) && !TaskStore.pendingIds(context).contains(id)) {
            TaskStore.prefs(context).edit().putLong("snoozeAt:" + id, System.currentTimeMillis() + 15 * 60 * 1000).putString("snoozeSignature:" + id, TaskPlan.signature(task)).commit();
            NotificationManagerCompat.from(context).cancel(id, 1); schedule(context); return;
        } }
    }
    static void deliver(Context context, String id) {
        if (!enabled(context) || !permitted(context) || TaskStore.pendingIds(context).contains(id)) return;
        JSONArray tasks = TaskStore.tasks(context);
        for (int i = 0; i < tasks.length(); i++) {
            JSONObject task = tasks.optJSONObject(i); if (task == null || !id.equals(task.optString("id")) || !TaskPlan.active(task)) continue;
            String signature = TaskPlan.signature(task);
            long snooze = signature.equals(TaskStore.prefs(context).getString("snoozeSignature:" + id, "")) ? TaskStore.prefs(context).getLong("snoozeAt:" + id, 0) : 0;
            long at = snooze > 0 ? snooze : TaskPlan.reminderAt(task); if (at == 0 || System.currentTimeMillis() < at || System.currentTimeMillis() > at + 60 * 60 * 1000) return;
            if (snooze == 0 && signature.equals(TaskStore.prefs(context).getString("fired:" + id, ""))) return;
            channels(context);
            boolean sound = TaskStore.prefs(context).getBoolean("remindersSoundEnabled", true);
            NotificationManagerCompat.from(context).notify(id, 1, taskBuilder(context, task, sound ? CHANNEL : QUIET, true).setContentTitle(task.optString("title")).setContentText(snooze > 0 ? "Отложенное напоминание" : "Начало в " + task.optString("dueTime") + " · напоминание за " + task.optInt("reminderMinutes") + " мин").setAutoCancel(true).setPriority(sound ? NotificationCompat.PRIORITY_HIGH : NotificationCompat.PRIORITY_LOW).setSilent(!sound).build());
            TaskStore.prefs(context).edit().putString("fired:" + id, signature).remove("snoozeAt:" + id).remove("snoozeSignature:" + id).apply();
        }
    }
}
