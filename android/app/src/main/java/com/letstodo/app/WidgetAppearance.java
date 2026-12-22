package com.letstodo.app;

import android.content.Context;
import android.widget.RemoteViews;

final class WidgetAppearance {
    private static String key(int id) { return "widgetOpacity:" + id; }
    static int opacity(Context context, int id) { return Math.max(20, Math.min(100, TaskStore.prefs(context).getInt(key(id), 96))); }
    static void save(Context context, int id, int value) { TaskStore.prefs(context).edit().putInt(key(id), Math.max(20, Math.min(100, value))).apply(); }
    static void remove(Context context, int[] ids) { android.content.SharedPreferences.Editor edit = TaskStore.prefs(context).edit(); for (int id : ids) edit.remove(key(id)); edit.apply(); }
    static void apply(Context context, RemoteViews view, int id) { view.setInt(R.id.widget_surface_image, "setImageAlpha", Math.round(opacity(context, id) * 255f / 100f)); }
}