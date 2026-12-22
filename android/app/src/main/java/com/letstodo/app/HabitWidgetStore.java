package com.letstodo.app;

import android.content.Context;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class HabitWidgetStore {
    private static final String HABITS = "widgetHabits";
    private static final String PENDING = "pendingHabitActions";

    record Row(String id, String title, int count, int goal, boolean timer, long timeMs, long startedAt) {}

    static synchronized boolean publish(Context context, JSONArray habits) {
        String value = habits.toString();
        if (value.equals(TaskStore.prefs(context).getString(HABITS, "[]"))) return false;
        if (!TaskStore.prefs(context).edit().putString(HABITS, value).commit()) {
            throw new IllegalStateException("Не удалось обновить виджет привычек");
        }
        return true;
    }

    static synchronized JSONArray pending(Context context) {
        return TaskStore.array(context, PENDING);
    }

    static synchronized List<Row> rows(Context context, String date) {
        JSONArray definitions = TaskStore.array(context, HABITS);
        JSONArray updates = pending(context);
        Map<String, Integer> pendingCounts = new HashMap<>();
        for (int i = 0; i < updates.length(); i++) {
            JSONObject action = updates.optJSONObject(i);
            if (action != null && date.equals(action.optString("date"))) {
                pendingCounts.merge(action.optString("habitId"), action.optInt("count"), Math::max);
            }
        }
        List<Row> rows = new ArrayList<>();
        for (int i = 0; i < definitions.length(); i++) {
            JSONObject habit = definitions.optJSONObject(i);
            if (habit == null) continue;
            JSONObject days = habit.optJSONObject("days");
            String id = habit.optString("id");
            int goal = habit.optInt("goal");
            if (id.isEmpty() || days == null || !days.has(date)) continue;
            if ("timer".equals(habit.optString("type"))) {
                rows.add(new Row(id, habit.optString("title"), 0, 0, true, Math.max(0, days.optLong(date)), Math.max(0, habit.optLong("startedAt"))));
                continue;
            }
            if (goal < 1) continue;
            int count = Math.max(days.optInt(date), pendingCounts.getOrDefault(id, Integer.MIN_VALUE));
            rows.add(new Row(id, habit.optString("title"), Math.min(goal, count), goal, false, 0, 0));
        }
        return rows;
    }

    static synchronized boolean increment(Context context, String id, String date) throws JSONException {
        JSONArray actions = pending(context);
        if (actions.length() >= 1000) return false;
        for (Row row : rows(context, date)) {
            if (row.timer() || !row.id().equals(id) || row.count() >= row.goal()) continue;
            actions.put(new JSONObject().put("id", UUID.randomUUID().toString()).put("habitId", id)
                .put("date", date).put("count", row.count() + 1));
            return TaskStore.prefs(context).edit().putString(PENDING, actions.toString()).commit();
        }
        return false;
    }

    static synchronized void acknowledge(Context context, JSONArray ids) {
        Set<String> applied = new HashSet<>();
        for (int i = 0; i < ids.length(); i++) applied.add(ids.optString(i));
        JSONArray remaining = new JSONArray();
        JSONArray actions = pending(context);
        for (int i = 0; i < actions.length(); i++) {
            JSONObject action = actions.optJSONObject(i);
            if (action != null && !applied.contains(action.optString("id"))) remaining.put(action);
        }
        TaskStore.prefs(context).edit().putString(PENDING, remaining.toString()).commit();
    }
}
