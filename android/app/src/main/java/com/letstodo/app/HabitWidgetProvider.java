package com.letstodo.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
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
            view.setOnClickPendingIntent(R.id.habit_widget_title, TaskWidgetProvider.open(context, "HABITS"));
            int height = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 180);
            int limit = Math.max(1, Math.min(12, (height - 66) / 44));
            view.removeAllViews(R.id.habit_widget_rows);
            for (int i = 0; i < Math.min(limit, habits.size()); i++) {
                HabitWidgetStore.Row habit = habits.get(i);
                RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.habit_widget_row);
                row.setTextViewText(R.id.habit_widget_name, habit.title());
                row.setTextViewText(R.id.habit_widget_count, habit.count() + "/" + habit.goal());
                row.setOnClickPendingIntent(R.id.habit_widget_name, TaskWidgetProvider.open(context, "HABIT", habit.id()));
                boolean done = habit.count() >= habit.goal();
                row.setTextViewText(R.id.habit_widget_mark, done ? "✓" : "+1");
                row.setContentDescription(R.id.habit_widget_mark, (done ? "Выполнено: " : "Отметить: ") + habit.title());
                if (!done) {
                    Intent mark = new Intent(context, HabitWidgetProvider.class).setAction(INCREMENT)
                        .setData(Uri.parse("letstodo://habit/mark/" + Uri.encode(habit.id()) + "/" + date))
                        .putExtra("habitId", habit.id()).putExtra("date", date);
                    row.setOnClickPendingIntent(R.id.habit_widget_mark, PendingIntent.getBroadcast(context, 0, mark,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
                } else row.setOnClickPendingIntent(R.id.habit_widget_mark, null);
                view.addView(R.id.habit_widget_rows, row);
            }
            view.setViewVisibility(R.id.habit_widget_empty, habits.isEmpty() ? View.VISIBLE : View.GONE);
            manager.updateAppWidget(id, view);
        }
    }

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
