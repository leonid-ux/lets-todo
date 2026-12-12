package com.letstodo.app;

import com.journeyapps.barcodescanner.CaptureActivity;
import com.journeyapps.barcodescanner.DecoratedBarcodeView;

public class PairQrActivity extends CaptureActivity {
    @Override protected DecoratedBarcodeView initializeContent() {
        setContentView(R.layout.pair_qr_screen);
        findViewById(R.id.pair_qr_cancel).setOnClickListener(view -> finish());
        return findViewById(com.google.zxing.client.android.R.id.zxing_barcode_scanner);
    }
}
