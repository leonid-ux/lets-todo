package com.letstodo.app;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DeviceSyncPlugin.class);
        registerPlugin(PrivacyPlugin.class);
        registerPlugin(TaskCompanionPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(DataExportPlugin.class);
        super.onCreate(savedInstanceState);
        WindowCompat.enableEdgeToEdge(getWindow());
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) return;
                getBridge().getWebView().evaluateJavascript(
                    "Boolean(window.letsTodoNavigation && window.letsTodoNavigation.back({animate:true}))",
                    handled -> { if (!"true".equals(handled)) moveTaskToBack(true); else TaskHaptics.feedback(MainActivity.this, "light"); }
                );
            }
        });
    }
}
