package com.letstodo.app;

import android.app.Activity;
import android.os.SystemClock;
import android.view.View;
import androidx.core.view.HapticFeedbackConstantsCompat;
import androidx.core.view.ViewCompat;

/** Use device-tuned UI effects and respect Android's system touch-feedback setting. */
final class TaskHaptics {
    private static long lastFeedback;
    static boolean feedback(Activity activity, String type) {
        if (!TaskStore.prefs(activity).getBoolean("hapticsEnabled", true)) return false;
        View view = activity.getWindow().getDecorView();
        if (!view.hasWindowFocus() || SystemClock.uptimeMillis() - lastFeedback < 65) return false;
        int effect;
        switch (type) {
            case "success": effect = HapticFeedbackConstantsCompat.CONFIRM; break;
            case "delete": effect = HapticFeedbackConstantsCompat.LONG_PRESS; break;
            case "error": effect = HapticFeedbackConstantsCompat.REJECT; break;
            case "selection": effect = HapticFeedbackConstantsCompat.CLOCK_TICK; break;
            default: effect = HapticFeedbackConstantsCompat.CONTEXT_CLICK;
        }
        boolean performed = ViewCompat.performHapticFeedback(view, effect);
        if (performed) lastFeedback = SystemClock.uptimeMillis();
        return performed;
    }
}
