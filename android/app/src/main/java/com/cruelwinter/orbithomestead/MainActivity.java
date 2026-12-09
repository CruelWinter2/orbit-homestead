package com.cruelwinter.orbithomestead;

import com.getcapacitor.BridgeActivity;

// Tells the game when the app is paused or back (screen off, another app, the home screen), so
// its sound stops even where the web view does not report itself hidden.
public class MainActivity extends BridgeActivity {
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
