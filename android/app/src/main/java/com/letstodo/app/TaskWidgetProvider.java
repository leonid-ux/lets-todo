package com.letstodo.app;

import android.app.*;
import android.appwidget.*;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.graphics.Paint;
import org.json.JSONArray;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.*;
import org.json.JSONObject;

public class TaskWidgetProvider extends AppWidgetProvider {
    static final String COMPLETE = "com.letstodo.app.WIDGET_COMPLETE";
    static PendingIntent open(Context context, String action) {
        return open(context, action, null);
    }
    static PendingIntent open(Context context, String action, String taskId) {
        Intent intent = new Intent(context, MainActivity.class).setAction("com.letstodo.app.OPEN_" + action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (taskId != null) intent.setData(Uri.parse("letstodo://task/" + Uri.encode(taskId))).putExtra("taskId", taskId);
        return PendingIntent.getActivity(context, action.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static void updateAll(Context context) { AppWidgetManager manager = AppWidgetManager.getInstance(context); new TaskWidgetProvider().onUpdate(context, manager, manager.getAppWidgetIds(new ComponentName(context, TaskWidgetProvider.class))); }
    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        String today = TaskPlan.today();
        JSONArray snapshot = TaskStore.tasks(context);
        Set<String> pending = TaskStore.pendingIds(context);
        List<JSONObject> tasks = TaskPlan.visible(snapshot, pending, today, false);
        Set<String> checked = new HashSet<>();
        SimpleDateFormat dayFormat = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        Set<String> pendingToday = new HashSet<>();
        JSONArray actions = TaskStore.array(context, "pending");
        for (int i = 0; i < actions.length(); i++) {
            JSONObject action = actions.optJSONObject(i);
            if (action != null && isToday(dayFormat, today, action.optLong("createdAt"))) pendingToday.add(action.optString("taskId"));
        }
        Set<String> visibleIds = new HashSet<>();
        for (JSONObject task : tasks) visibleIds.add(task.optString("id"));
        for (int i = 0; i < snapshot.length(); i++) {
            JSONObject task = snapshot.optJSONObject(i);
            if (task == null || task.optBoolean("private") || task.optLong("archiveClearedAt") > 0) continue;
            String taskId = task.optString("id");
            if (visibleIds.contains(taskId)) continue;
            boolean done = pendingToday.contains(taskId) || isToday(dayFormat, today, task.optLong("completedAt"));
            JSONArray history = task.optJSONArray("completionHistory");
            if (history != null) for (int j = 0; !done && j < history.length(); j++) done = isToday(dayFormat, today, history.optLong(j));
            if (done) { tasks.add(task); checked.add(taskId); }
        }
        for (int id : ids) {
            RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.task_widget);
            WidgetAppearance.apply(context, view, id);
            view.setTextViewText(R.id.widget_date, dateLabel());
            view.setOnClickPendingIntent(R.id.widget_title, open(context, "TASKS")); view.setOnClickPendingIntent(R.id.widget_add, open(context, "ADD")); view.setOnClickPendingIntent(R.id.widget_more, open(context, "TASKS"));
            int height = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 250);
            int limit = Math.max(1, Math.min(12, (height - 112) / 44));
            view.removeAllViews(R.id.widget_tasks);
            for (int i = 0; i < Math.min(limit, tasks.size()); i++) {
                JSONObject task = tasks.get(i); String taskId = task.optString("id");
                RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.task_widget_row);
                row.setTextViewText(R.id.widget_task_title, task.optString("title"));
                row.setOnClickPendingIntent(R.id.widget_task_title, open(context, "TASK", taskId));
                if (checked.contains(taskId)) {
                    row.setImageViewResource(R.id.widget_check_icon, R.drawable.widget_icon_checked);
                    row.setInt(R.id.widget_check_icon, "setBackgroundResource", R.drawable.widget_checkbox_checked);
                    row.setInt(R.id.widget_task_title, "setPaintFlags", Paint.ANTI_ALIAS_FLAG | Paint.STRIKE_THRU_TEXT_FLAG);
                    row.setContentDescription(R.id.widget_complete, "Выполнено");
                    row.setOnClickPendingIntent(R.id.widget_complete, null);
                } else if (TaskPlan.canComplete(task)) {
                    Intent complete = new Intent(context, TaskWidgetProvider.class).setAction(COMPLETE).setData(Uri.parse("letstodo://complete/" + Uri.encode(taskId) + "/" + Uri.encode(TaskPlan.signature(task)))).putExtra("taskId", taskId).putExtra("signature", TaskPlan.signature(task));
                    row.setOnClickPendingIntent(R.id.widget_complete, PendingIntent.getBroadcast(context, 0, complete, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
                } else {
                    row.setContentDescription(R.id.widget_complete, "Открыть подзадачи");
                    row.setOnClickPendingIntent(R.id.widget_complete, open(context, "TASK", taskId));
                }
                view.addView(R.id.widget_tasks, row);
            }
            view.setViewVisibility(R.id.widget_tasks, tasks.isEmpty() ? View.GONE : View.VISIBLE);
            view.setViewVisibility(R.id.widget_empty, tasks.isEmpty() ? View.VISIBLE : View.GONE);
            view.setTextViewText(R.id.widget_more, tasks.size() > limit ? "Ещё задач: " + (tasks.size() - limit) : "Открыть задачи");
            manager.updateAppWidget(id, view);
        }
        TaskNotifications.updateOverdue(context);
    }
    static String dateLabel() {
        String dateLabel = new SimpleDateFormat("EEEE, d MMMM", new Locale("ru")).format(new Date());
        return Character.toUpperCase(dateLabel.charAt(0)) + dateLabel.substring(1);
    }
    private static boolean isToday(SimpleDateFormat format, String date, long time) { return time > 0 && date.equals(format.format(new Date(time))); }
    @Override public void onDeleted(Context context, int[] ids) { WidgetAppearance.remove(context, ids); super.onDeleted(context, ids); }
    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) { onUpdate(context, manager, new int[]{id}); }
    @Override public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (COMPLETE.equals(intent.getAction())) {
            if (!TaskNotifications.matchesTask(context, intent.getStringExtra("taskId"), intent.getStringExtra("signature"))) return;
            try {
                if (TaskStore.complete(context, intent.getStringExtra("taskId"))) TaskNotifications.cancelTask(context, intent.getStringExtra("taskId"));
            } catch (Exception ignored) {}
            updateAll(context); TaskNotifications.schedule(context);
            TaskCompanionPlugin.signalTaskChange();
        }
    }
}
