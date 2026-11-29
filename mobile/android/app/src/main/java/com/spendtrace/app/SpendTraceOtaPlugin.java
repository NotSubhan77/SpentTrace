package com.spendtrace.app;

import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.zip.GZIPInputStream;

@CapacitorPlugin(name = "SpendTraceOta")
public class SpendTraceOtaPlugin extends Plugin {

    private static final String BUILTIN_VERSION = "0.00.25";

    public static File getOtaCurrentDir(android.content.Context ctx) {
        return new File(new File(ctx.getFilesDir(), "ota"), "current");
    }

    public static String readActiveVersion(android.content.Context ctx) {
        try {
            File verFile = new File(getOtaCurrentDir(ctx), "version.json");
            File idxFile = new File(new File(getOtaCurrentDir(ctx), "out"), "index.html");
            if (verFile.exists() && idxFile.exists()) {
                byte[] bytes = readAllBytes(verFile);
                JSONObject obj = new JSONObject(new String(bytes, StandardCharsets.UTF_8));
                String v = obj.optString("version", "").trim();
                if (!v.isEmpty() && compareSemver(v, BUILTIN_VERSION) > 0) {
                    return v;
                }
            }
        } catch (Exception ignored) {}
        return BUILTIN_VERSION;
    }

    public static int compareSemver(String a, String b) {
        String[] pa = a.replaceAll("^[vV]", "").split("\\.");
        String[] pb = b.replaceAll("^[vV]", "").split("\\.");
        int len = Math.max(pa.length, pb.length);
        for (int i = 0; i < len; i++) {
            int da = 0;
            int db = 0;
            try { if (i < pa.length) da = Integer.parseInt(pa[i].replaceAll("[^0-9]", "")); } catch (Exception ignored) {}
            try { if (i < pb.length) db = Integer.parseInt(pb[i].replaceAll("[^0-9]", "")); } catch (Exception ignored) {}
            if (da > db) return 1;
            if (da < db) return -1;
        }
        return 0;
    }

    private static byte[] readAllBytes(File f) throws Exception {
        try (FileInputStream fis = new FileInputStream(f); ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = fis.read(buf)) != -1) bos.write(buf, 0, n);
            return bos.toByteArray();
        }
    }

    private static void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] kids = f.listFiles();
            if (kids != null) {
                for (File k : kids) deleteRecursive(k);
            }
        }
        f.delete();
    }

    @PluginMethod
    public void getActiveVersion(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("version", readActiveVersion(getContext()));
        ret.put("builtinVersion", BUILTIN_VERSION);
        call.resolve(ret);
    }

    @PluginMethod
    public void applyOtaBundle(PluginCall call) {
        String bundleUrl = call.getString("bundleUrl", "");
        if (bundleUrl == null || bundleUrl.isEmpty()) {
            call.reject("Missing OTA bundleUrl");
            return;
        }

        new Thread(() -> {
            try {
                emitProgress(5, 0, 100);
                URL url = new URL(bundleUrl + (bundleUrl.contains("?") ? "&" : "?") + "t=" + System.currentTimeMillis());
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setRequestProperty("User-Agent", "SpendTrace-Android-OTA");
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.connect();

                if (conn.getResponseCode() < 200 || conn.getResponseCode() >= 300) {
                    conn.disconnect();
                    String fallback = "https://raw.githubusercontent.com/NotSubhan77/SpentTrace/main/updates/bundle.json.gz?t=" + System.currentTimeMillis();
                    conn = (HttpURLConnection) new URL(fallback).openConnection();
                    conn.setRequestProperty("User-Agent", "SpendTrace-Android-OTA");
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.connect();
                }

                if (conn.getResponseCode() < 200 || conn.getResponseCode() >= 300) {
                    call.reject("Download failed: HTTP " + conn.getResponseCode());
                    return;
                }

                int total = conn.getContentLength();
                ByteArrayOutputStream gzOut = new ByteArrayOutputStream();
                try (InputStream is = conn.getInputStream()) {
                    byte[] buf = new byte[16384];
                    int read;
                    int received = 0;
                    while ((read = is.read(buf)) != -1) {
                        gzOut.write(buf, 0, read);
                        received += read;
                        int pct = total > 0 ? Math.min(80, (int) ((received * 80L) / total)) : 45;
                        emitProgress(pct, received, total);
                    }
                }

                emitProgress(85, 85, 100);
                ByteArrayOutputStream jsonOut = new ByteArrayOutputStream();
                try (GZIPInputStream gis = new GZIPInputStream(new java.io.ByteArrayInputStream(gzOut.toByteArray()))) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = gis.read(buf)) != -1) jsonOut.write(buf, 0, n);
                }

                JSONObject bundle = new JSONObject(jsonOut.toString("UTF-8"));
                String newVer = bundle.optString("version", BUILTIN_VERSION);
                JSONObject files = bundle.getJSONObject("files");

                File otaRoot = new File(getContext().getFilesDir(), "ota");
                File staging = new File(otaRoot, "staging_" + System.currentTimeMillis());
                File outDir = new File(staging, "out");
                outDir.mkdirs();

                Iterator<String> keys = files.keys();
                while (keys.hasNext()) {
                    String rel = keys.next();
                    if (!rel.startsWith("out/")) continue;
                    String sub = rel.substring(4);
                    if (sub.contains("..")) continue;
                    File dest = new File(outDir, sub);
                    File parent = dest.getParentFile();
                    if (parent != null && !parent.exists()) parent.mkdirs();
                    byte[] data = Base64.decode(files.getString(rel), Base64.DEFAULT);
                    try (FileOutputStream fos = new FileOutputStream(dest)) {
                        fos.write(data);
                    }
                }

                JSONObject meta = new JSONObject();
                meta.put("version", newVer);
                meta.put("appliedAt", System.currentTimeMillis());
                try (FileOutputStream fos = new FileOutputStream(new File(staging, "version.json"))) {
                    fos.write(meta.toString().getBytes(StandardCharsets.UTF_8));
                }

                emitProgress(95, 95, 100);
                File current = getOtaCurrentDir(getContext());
                File old = new File(otaRoot, "old_" + System.currentTimeMillis());
                if (current.exists()) current.renameTo(old);
                if (!staging.renameTo(current)) {
                    if (old.exists()) old.renameTo(current);
                    call.reject("Could not activate Android OTA bundle.");
                    return;
                }
                deleteRecursive(old);
                emitProgress(100, 100, 100);

                File activeOut = new File(current, "out");
                getActivity().runOnUiThread(() -> {
                    getBridge().setServerBasePath(activeOut.getAbsolutePath());
                });

                JSObject ret = new JSObject();
                ret.put("version", newVer);
                ret.put("path", activeOut.getAbsolutePath());
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Android OTA error: " + e.getMessage());
            }
        }).start();
    }

    private void emitProgress(int percent, int received, int total) {
        JSObject d = new JSObject();
        d.put("percent", percent);
        d.put("receivedBytes", received);
        d.put("totalBytes", total);
        notifyListeners("otaProgress", d);
    }
}
