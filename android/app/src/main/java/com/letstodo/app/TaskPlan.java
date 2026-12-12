package com.letstodo.app;

import java.text.SimpleDateFormat;
import java.util.*;
import org.json.*;

final class TaskPlan {
    static String today() { return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()); }
    static boolean active(JSONObject task) { return !task.optBoolean("completed") && !task.optBoolean("private") && task.optLong("archiveClearedAt") == 0; }
    static boolean canComplete(JSONObject task) { return active(task) && !task.optBoolean("completionBlocked"); }
    static long reminderAt(JSONObject task) {
        if (!active(task) || task.optInt("reminderMinutes") <= 0) return 0;
        String date = task.optString("dueDate"), time = task.optString("dueTime");
        if (!date.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}") || !time.matches("[0-9]{2}:[0-9]{2}")) return 0;
        try { SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US); format.setLenient(false); return format.parse(date + " " + time).getTime() - task.optInt("reminderMinutes") * 60000L; } catch (Exception ignored) { return 0; }
    }
    static String signature(JSONObject task) { return task.optString("dueDate") + "|" + task.optString("dueTime") + "|" + task.optInt("reminderMinutes"); }
    static int completedToday(JSONArray tasks, String date) {
        int count = 0;
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        for (int i = 0; i < tasks.length(); i++) {
            JSONObject task = tasks.optJSONObject(i); if (task == null || task.optBoolean("private")) continue;
            boolean done = task.optLong("completedAt") > 0 && date.equals(format.format(new Date(task.optLong("completedAt"))));
            JSONArray history = task.optJSONArray("completionHistory");
            if (history != null) for (int j = 0; !done && j < history.length(); j++) {
                long completedAt = history.optLong(j);
                done = completedAt > 0 && date.equals(format.format(new Date(completedAt)));
            }
            if (done) count++;
        }
        return count;
    }
    static long nextDigest(String time, long now) {
        if (time == null || !time.matches("(?:[01][0-9]|2[0-3]):[0-5][0-9]")) time = "21:00";
        Calendar next = Calendar.getInstance(); next.setTimeInMillis(now); next.set(Calendar.HOUR_OF_DAY, Integer.parseInt(time.substring(0, 2))); next.set(Calendar.MINUTE, Integer.parseInt(time.substring(3))); next.set(Calendar.SECOND, 0); next.set(Calendar.MILLISECOND, 0);
        if (next.getTimeInMillis() <= now) next.add(Calendar.DAY_OF_YEAR, 1);
        return next.getTimeInMillis();
    }
    static List<JSONObject> visible(JSONArray tasks, Set<String> pending, String date, boolean overdueOnly) {
        List<JSONObject> result = new ArrayList<>();
        for (int i = 0; i < tasks.length(); i++) {
            JSONObject task = tasks.optJSONObject(i); if (task == null || !active(task) || pending.contains(task.optString("id"))) continue;
            String due = task.isNull("dueDate") ? "" : task.optString("dueDate");
            if (overdueOnly ? !due.isEmpty() && due.compareTo(date) < 0 : due.isEmpty() || due.compareTo(date) <= 0) result.add(task);
        }
        Collections.sort(result, (a, b) -> {
            String ad = a.isNull("dueDate") ? date : a.optString("dueDate", date), bd = b.isNull("dueDate") ? date : b.optString("dueDate", date);
            if (ad.isEmpty()) ad = date; if (bd.isEmpty()) bd = date;
            int order = ad.compareTo(bd); return order != 0 ? order : a.optString("dueTime", "99:99").compareTo(b.optString("dueTime", "99:99"));
        });
        return result;
    }
}
