package com.letstodo.app;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.*;

public final class WidgetSettingsActivity extends Activity {
    private int dp(float n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        final int id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        final Intent result = new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        setResult(RESULT_CANCELED, result);
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        AppWidgetProviderInfo info = manager.getAppWidgetInfo(id);
        if (info == null || !getPackageName().equals(info.provider.getPackageName())) { finish(); return; }
        boolean tasks = info.provider.getClassName().equals(TaskWidgetProvider.class.getName());
        if (!tasks && !info.provider.getClassName().equals(HabitWidgetProvider.class.getName())) { finish(); return; }
        int textColor = getColor(R.color.widget_text);
        int secondary = getColor(R.color.widget_secondary);
        int surface = getColor(R.color.widget_surface);
        boolean dark = (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES;
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL); content.setPadding(dp(24),dp(32),dp(24),dp(24));
        content.setBackgroundColor(dark ? Color.rgb(16,18,20) : Color.WHITE);
        TextView title = new TextView(this); title.setText("Настройки виджета"); title.setTextSize(23); title.setTextColor(textColor); title.setTypeface(null, android.graphics.Typeface.BOLD); content.addView(title);
        TextView description = new TextView(this); description.setText("Настройте прозрачность подложки. Текст и кнопки останутся непрозрачными."); description.setTextSize(14); description.setTextColor(secondary); description.setPadding(0,dp(8),0,dp(24)); content.addView(description);
        FrameLayout stage = new FrameLayout(this); stage.setBackgroundColor(dark ? Color.rgb(52,76,88) : Color.rgb(193,212,222));
        LinearLayout.LayoutParams stageParams = new LinearLayout.LayoutParams(-1, dp(144)); content.addView(stage, stageParams);
        TextView sample = new TextView(this); sample.setText(tasks ? "Сегодня\n\n☐  Проверить макеты" : "Сегодня\n\nЧтение      12:04"); sample.setTextColor(textColor); sample.setTextSize(16); sample.setPadding(dp(18),dp(16),dp(18),dp(16));
        GradientDrawable bg = new GradientDrawable(); bg.setColor(surface); bg.setCornerRadius(dp(24));
        sample.setBackground(bg);
        FrameLayout.LayoutParams sampleParams = new FrameLayout.LayoutParams(-1, -1); sampleParams.setMargins(dp(12),dp(12),dp(12),dp(12)); stage.addView(sample,sampleParams);
        TextView value = new TextView(this); value.setTextSize(16); value.setTextColor(textColor); value.setPadding(0,dp(24),0,dp(6)); content.addView(value);
        SeekBar slider = new SeekBar(this); slider.setMax(80); slider.setProgress(WidgetAppearance.opacity(this,id)-20); content.addView(slider,new LinearLayout.LayoutParams(-1,dp(48)));
        java.util.function.IntConsumer display = n -> { value.setText("Непрозрачность подложки: "+n+"%"); bg.setAlpha(Math.round(n*255f/100f)); };
        display.accept(slider.getProgress()+20);
        slider.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            public void onProgressChanged(SeekBar s, int progress, boolean fromUser) { display.accept(progress+20); }
            public void onStartTrackingTouch(SeekBar s) {}
            public void onStopTrackingTouch(SeekBar s) {}
        });
        LinearLayout buttons = new LinearLayout(this); buttons.setGravity(Gravity.END); buttons.setPadding(0,dp(24),0,0); content.addView(buttons);
        Button cancel = new Button(this); cancel.setText("Отмена"); cancel.setOnClickListener(v -> finish()); buttons.addView(cancel);
        Button save = new Button(this); save.setText("Сохранить"); save.setOnClickListener(v -> {
            WidgetAppearance.save(this,id,slider.getProgress()+20);
            if(tasks) new TaskWidgetProvider().onUpdate(this,manager,new int[]{id}); else new HabitWidgetProvider().onUpdate(this,manager,new int[]{id});
            setResult(RESULT_OK,result); finish();
        }); buttons.addView(save);
        setContentView(content);
    }
}