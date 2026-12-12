package com.letstodo.app;

import android.content.*;
import java.util.*;
import org.json.*;

final class TaskStore {
    static SharedPreferences prefs(Context context) { return context.getSharedPreferences("task-companion", Context.MODE_PRIVATE); }
    static JSONArray array(Context context, String key) { try { return new JSONArray(prefs(context).getString(key, "[]")); } catch (Exception ignored) { return new JSONArray(); } }
    static JSONArray tasks(Context context) { return array(context, "tasks"); }
    static Set<String> pendingIds(Context context) { Set<String> ids = new HashSet<>(); JSONArray actions = array(context, "pending"); for (int i = 0; i < actions.length(); i++) ids.add(actions.optJSONObject(i).optString("taskId")); return ids; }
    static synchronized boolean publish(Context context, JSONArray tasks) {
        String value = tasks.toString(); if (value.equals(prefs(context).getString("tasks", "[]"))) return false;
        if (!prefs(context).edit().putString("tasks", value).commit()) throw new IllegalStateException("Не удалось обновить виджет: недостаточно места"); return true;
    }
    static synchronized boolean complete(Context context, String id) throws Exception {
        JSONArray pending = array(context, "pending");
        if (pending.length() >= 1000 || pendingIds(context).contains(id)) return false;
        JSONArray tasks = tasks(context);
        for (int i = 0; i < tasks.length(); i++) { JSONObject task = tasks.optJSONObject(i); if (task != null && id.equals(task.optString("id")) && TaskPlan.canComplete(task)) {
            pending.put(new JSONObject().put("id", UUID.randomUUID().toString()).put("taskId", id).put("dueDate", task.opt("dueDate")).put("createdAt", System.currentTimeMillis()));
            return prefs(context).edit().putString("pending", pending.toString()).commit();
        } }
        return false;
    }
    static synchronized void acknowledge(Context context, JSONArray ids) {
        Set<String> applied = new HashSet<>(); for (int i = 0; i < ids.length(); i++) applied.add(ids.optString(i));
        JSONArray remaining = new JSONArray(), pending = array(context, "pending");
        for (int i = 0; i < pending.length(); i++) if (!applied.contains(pending.optJSONObject(i).optString("id"))) remaining.put(pending.optJSONObject(i));
        prefs(context).edit().putString("pending", remaining.toString()).commit();
    }
}
