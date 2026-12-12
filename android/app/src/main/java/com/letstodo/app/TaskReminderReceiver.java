package com.letstodo.app;
import android.content.*;

public class TaskReminderReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (TaskNotifications.REMINDER.equals(intent.getAction())) TaskNotifications.deliver(context, intent.getStringExtra("taskId"));
        else if (TaskNotifications.TEST.equals(intent.getAction())) TaskNotifications.test(context);
        else { if (TaskNotifications.DIGEST.equals(intent.getAction())) TaskNotifications.digest(context); TaskNotifications.schedule(context); TaskWidgetProvider.updateAll(context); HabitWidgetProvider.updateAll(context); }
    }
}
