package com.letstodo.app;
import static org.junit.Assert.*;
import java.util.*;
import java.text.SimpleDateFormat;
import org.json.*;
import org.junit.Test;

public class TaskPlanTest {
    @Test public void reminderUsesLocalTimeAndExcludesCompleted() throws Exception {
        JSONObject task = new JSONObject().put("id", "a").put("dueDate", "2026-12-11").put("dueTime", "15:30").put("reminderMinutes", 10);
        assertEquals(new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).parse("2026-12-11 15:20").getTime(), TaskPlan.reminderAt(task));
        task.put("completed", true); assertEquals(0, TaskPlan.reminderAt(task)); task.put("completed", false).put("dueDate", "2026-99-99"); assertEquals(0, TaskPlan.reminderAt(task));
    }
    @Test public void widgetAndSummaryExcludePrivateFutureDoneAndPending() throws Exception {
        JSONArray tasks = new JSONArray("[{\"id\":\"overdue\",\"dueDate\":\"2026-12-09\"},{\"id\":\"today\",\"dueDate\":\"2026-12-10\"},{\"id\":\"undated\",\"dueDate\":null},{\"id\":\"future\",\"dueDate\":\"2026-12-11\"},{\"id\":\"private\",\"private\":true},{\"id\":\"done\",\"completed\":true}]");
        assertEquals(3, TaskPlan.visible(tasks, Collections.emptySet(), "2026-12-10", false).size());
        assertEquals("overdue", TaskPlan.visible(tasks, Collections.emptySet(), "2026-12-10", true).get(0).getString("id"));
        assertEquals(2, TaskPlan.visible(tasks, Collections.singleton("today"), "2026-12-10", false).size());
    }
    @Test public void digestCountsTodayAndSchedulesNextDay() throws Exception {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US);
        long now = format.parse("2026-12-10 21:30").getTime();
        assertEquals(format.parse("2026-12-11 21:00").getTime(), TaskPlan.nextDigest("21:00", now));
        assertEquals(format.parse("2026-12-10 22:00").getTime(), TaskPlan.nextDigest("22:00", now));
        JSONArray tasks = new JSONArray().put(new JSONObject().put("completedAt", now)).put(new JSONObject().put("completionHistory", new JSONArray().put(now))).put(new JSONObject().put("completedAt", now).put("private", true));
        assertEquals(2, TaskPlan.completedToday(tasks, "2026-12-10"));
    }
}
