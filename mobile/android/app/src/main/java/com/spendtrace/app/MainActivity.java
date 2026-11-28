package com.spendtrace.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SpendTraceOtaPlugin.class);
        registerPlugin(SpendTraceNativePlugin.class);
        super.onCreate(savedInstanceState);

        // If a newer Live OTA bundle was applied on-device, boot directly from it!
        try {
            String activeVer = SpendTraceOtaPlugin.readActiveVersion(this);
            File otaOut = new File(SpendTraceOtaPlugin.getOtaCurrentDir(this), "out");
            if (SpendTraceOtaPlugin.compareSemver(activeVer, "0.00.15") > 0 && new File(otaOut, "index.html").exists()) {
                if (getBridge() != null) {
                    getBridge().setServerBasePath(otaOut.getAbsolutePath());
                }
            }
        } catch (Exception ignored) {}
    }
}
