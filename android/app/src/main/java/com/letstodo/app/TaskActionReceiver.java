package com.letstodo.app;
import android.content.*;

public class TaskActionReceiver extends BroadcastReceiver {
    static final String COMPLETE = "com.letstodo.app.NOTIFICATION_COMPLETE", SNOOZE = "com.letstodo.app.NOTIFICATION_SNOOZE";
    @Override public void onReceive(Context context, Intent intent) {
        String id = intent.getStringExtra("taskId"); if (id == null) return;
        if (!TaskNotifications.matchesTask(context, id, intent.getStringExtra("signature"))) return;
        if (COMPLETE.equals(intent.getAction())) {
            try {
                if (!TaskStore.complete(context, id)) return;
                TaskNotifications.cancelTask(context, id);
            } catch (Exception ignored) { return; }
            TaskWidgetProvider.updateAll(context); TaskNotifications.schedule(context); TaskCompanionPlugin.signalTaskChange();
        } else if (SNOOZE.equals(intent.getAction())) TaskNotifications.snooze(context, id);
    }
}
