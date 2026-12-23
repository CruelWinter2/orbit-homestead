package com.cruelwinter.orbithomestead;

import android.os.Bundle;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

// Tells the game when the app is paused or back (screen off, another app, the home screen), so
// its sound stops even where the web view does not report itself hidden.
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // the phone's own load readings for the performance reports
        registerPlugin(DeviceLoadPlugin.class);
        super.onCreate(savedInstanceState);
        // The game draws 60 frames a second, so a faster screen is asked to run at 60 while the
        // game is open: less work for the phone, and less heat.
        WindowManager.LayoutParams lp = getWindow().getAttributes();
        lp.preferredRefreshRate = 60f;
        getWindow().setAttributes(lp);
    }

    @Override
    public void onPause() {
        super.onPause();
        if (bridge != null) bridge.triggerWindowJSEvent("apppause");
    }

    @Override
    public void onResume() {
        super.onResume();
        if (bridge != null) bridge.triggerWindowJSEvent("appresume");
    }
}
