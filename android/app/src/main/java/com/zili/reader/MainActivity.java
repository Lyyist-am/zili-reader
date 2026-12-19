package com.zili.reader;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ZiliOverlayPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        // ACTION_PROCESS_TEXT, ACTION_SEND and zili://lookup all arrive here.
        // The plugin retains a "selection" event until the React listener is ready.
        ZiliOverlayPlugin.captureFromIntent(intent);
    }
}
