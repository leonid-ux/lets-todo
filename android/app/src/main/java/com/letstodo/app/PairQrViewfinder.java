package com.letstodo.app;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.util.AttributeSet;
import com.journeyapps.barcodescanner.ViewfinderView;

public class PairQrViewfinder extends ViewfinderView {
    private final Paint outline = new Paint(Paint.ANTI_ALIAS_FLAG);

    public PairQrViewfinder(Context context, AttributeSet attributes) {
        super(context, attributes);
        outline.setColor(Color.WHITE);
        outline.setStyle(Paint.Style.STROKE);
        outline.setStrokeWidth(2 * getResources().getDisplayMetrics().density);
    }

    @Override public void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        if (framingRect != null) canvas.drawRect(framingRect, outline);
    }
}
