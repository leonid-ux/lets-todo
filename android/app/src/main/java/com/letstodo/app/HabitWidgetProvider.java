package com.letstodo.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import java.util.Calendar;
import java.util.Locale;
import android.view.View;
import android.widget.RemoteViews;
import java.util.List;
import org.json.JSONException;

public class HabitWidgetProvider extends AppWidgetProvider {
    private static final String INCREMENT = "com.letstodo.app.WIDGET_HABIT_INCREMENT";

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, HabitWidgetProvider.class));
        if (ids.length > 0) new HabitWidgetProvider().onUpdate(context, manager, ids);
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        String date = TaskPlan.today();
        List<HabitWidgetStore.Row> habits = HabitWidgetStore.rows(context, date);
        for (int id : ids) {
            RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.habit_widget);
            WidgetAppearance.apply(context, view, id);
            view.setOnClickPendingIntent(R.id.habit_widget_title, TaskWidgetProvider.open(context, "HABITS"));
            view.setTextViewText(R.id.habit_widget_date, TaskWidgetProvider.dateLabel());
            int height = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 180);
            int limit = Math.max(1, Math.min(12, (height - 80) / 40));
            view.removeAllViews(R.id.habit_widget_rows);
            for (int i = 0; i < Math.min(limit, habits.size()); i++) {
                HabitWidgetStore.Row habit = habits.get(i);
                if (habit.timer()) {
                    view.addView(R.id.habit_widget_rows, timerRow(context, habit));
                    continue;
                }
                RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.habit_widget_row);
                row.setTextViewText(R.id.habit_widget_name, habit.title());
                row.setTextViewText(R.id.habit_widget_count, habit.count() + "/" + habit.goal());
                row.setOnClickPendingIntent(R.id.habit_widget_name, TaskWidgetProvider.open(context, "HABIT", habit.id()));
                boolean done = habit.count() >= habit.goal();
                row.setImageViewResource(R.id.habit_widget_mark, done ? R.drawable.widget_icon_check : R.drawable.widget_icon_plus);
                row.setContentDescription(R.id.habit_widget_action, (done ? "Выполнено: " : "Отметить: ") + habit.title());
                if (!done) {
                    Intent mark = new Intent(context, HabitWidgetProvider.class).setAction(INCREMENT)
                        .setData(Uri.parse("letstodo://habit/mark/" + Uri.encode(habit.id()) + "/" + date))
                        .putExtra("habitId", habit.id()).putExtra("date", date);
                    row.setOnClickPendingIntent(R.id.habit_widget_action, PendingIntent.getBroadcast(context, 0, mark,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
                } else row.setOnClickPendingIntent(R.id.habit_widget_action, null);
                view.addView(R.id.habit_widget_rows, row);
            }
            view.setViewVisibility(R.id.habit_widget_empty, habits.isEmpty() ? View.VISIBLE : View.GONE);
            manager.updateAppWidget(id, view);
        }
    }

    private static RemoteViews timerRow(Context context, HabitWidgetStore.Row habit) {
        RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.timer_widget_row);
        boolean running = habit.startedAt() > 0;
        row.setTextViewText(R.id.timer_widget_name, habit.title());
        row.setOnClickPendingIntent(R.id.timer_widget_name, TaskWidgetProvider.open(context, "HABIT", habit.id()));
        row.setViewVisibility(R.id.timer_widget_count, running ? View.GONE : View.VISIBLE);
        row.setViewVisibility(R.id.timer_widget_clock, running ? View.VISIBLE : View.GONE);
        long total = habit.timeMs();
        if (running) {
            Calendar day = Calendar.getInstance();
            day.set(Calendar.HOUR_OF_DAY, 0); day.set(Calendar.MINUTE, 0); day.set(Calendar.SECOND, 0); day.set(Calendar.MILLISECOND, 0);
            total += Math.max(0, System.currentTimeMillis() - Math.max(habit.startedAt(), day.getTimeInMillis()));
            row.setChronometer(R.id.timer_widget_clock, SystemClock.elapsedRealtime() - total, null, true);
        } else {
            long seconds = total / 1000;
            row.setTextViewText(R.id.timer_widget_count, String.format(Locale.ROOT, "%02d:%02d:%02d", seconds/3600, seconds/60%60, seconds%60));
        }
        row.setImageViewResource(R.id.timer_widget_mark, running ? R.drawable.widget_icon_stop : R.drawable.widget_icon_play);
        row.setContentDescription(R.id.timer_widget_action, (running ? "Остановить: " : "Запустить: ") + habit.title());
        row.setOnClickPendingIntent(R.id.timer_widget_action, TaskWidgetProvider.open(context, running ? "TIMER_STOP" : "TIMER_START", habit.id()));
        return row;
    }

    @Override public void onDeleted(Context context, int[] ids) { WidgetAppearance.remove(context, ids); super.onDeleted(context, ids); }
    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        onUpdate(context, manager, new int[] {id});
    }

    @Override public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (!INCREMENT.equals(intent.getAction())) return;
        String date = TaskPlan.today();
        if (date.equals(intent.getStringExtra("date"))) {
            try {
                if (HabitWidgetStore.increment(context, intent.getStringExtra("habitId"), date)) {
                    TaskCompanionPlugin.signalTaskChange();
                }
            } catch (JSONException ignored) {}
        }
        updateAll(context);
    }
}
