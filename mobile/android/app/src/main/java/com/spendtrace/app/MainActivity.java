package com.spendtrace.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {
    public static final Object RESUME_LOCK = new Object();
    public static volatile boolean isActivityResumed = false;

    public static void waitUntilResumed(long timeoutMs) {
        long deadline = System.currentTimeMillis() + timeoutMs;
        synchronized (RESUME_LOCK) {
            while (!isActivityResumed) {
                long rem = deadline - System.currentTimeMillis();
                if (rem <= 0) break;
                try {
                    RESUME_LOCK.wait(Math.min(rem, 500));
                } catch (InterruptedException ignored) {
                    break;
                }
            }
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SpendTraceOtaPlugin.class);
        registerPlugin(SpendTraceNativePlugin.class);
        super.onCreate(savedInstanceState);

        // If a newer Live OTA bundle was applied on-device, boot directly from it!
        try {
            String activeVer = SpendTraceOtaPlugin.readActiveVersion(this);
            File otaOut = new File(SpendTraceOtaPlugin.getOtaCurrentDir(this), "out");
            if (SpendTraceOtaPlugin.compareSemver(activeVer, "0.00.30") > 0 && new File(otaOut, "index.html").exists()) {
                if (getBridge() != null) {
                    getBridge().setServerBasePath(otaOut.getAbsolutePath());
                }
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onResume() {
        super.onResume();
        synchronized (RESUME_LOCK) {
            isActivityResumed = true;
            RESUME_LOCK.notifyAll();
        }
    }

    @Override
    public void onPause() {
        synchronized (RESUME_LOCK) {
            isActivityResumed = false;
        }
        super.onPause();
    }
}
