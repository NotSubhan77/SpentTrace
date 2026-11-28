package com.spendtrace.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Map;

@CapacitorPlugin(
    name = "SpendTraceNative",
    permissions = {
        @Permission(alias = "camera", strings = { Manifest.permission.CAMERA })
    }
)
public class SpendTraceNativePlugin extends Plugin {

    @PluginMethod
    public void requestCameraPermission(PluginCall call) {
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("camera", call, "cameraPermCallback");
    }

    @PermissionCallback
    private void cameraPermCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", getPermissionState("camera") == PermissionState.GRANTED);
        call.resolve(ret);
    }

    private volatile ServerSocket activeOAuthSocket = null;
    private WebView activePrintWebView = null;

    private static String base64Url(byte[] data) {
        return Base64.encodeToString(data, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }

    private static String readStream(InputStream is) throws Exception {
        if (is == null) return "";
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = is.read(buf)) != -1) bos.write(buf, 0, n);
        return bos.toString("UTF-8");
    }

    private static Map<String, String> parseQuery(String query) {
        Map<String, String> map = new HashMap<>();
        if (query == null) return map;
        for (String pair : query.split("&")) {
            int idx = pair.indexOf('=');
            if (idx > 0) {
                try {
                    String k = URLDecoder.decode(pair.substring(0, idx), "UTF-8");
                    String v = URLDecoder.decode(pair.substring(idx + 1), "UTF-8");
                    map.put(k, v);
                } catch (Exception ignored) {}
            }
        }
        return map;
    }

    private void closeActiveSocket() {
        ServerSocket s = activeOAuthSocket;
        activeOAuthSocket = null;
        if (s != null) {
            try { s.close(); } catch (Exception ignored) {}
        }
    }

    private HttpURLConnection openActiveConnection(String urlStr) throws Exception {
        URL url = new URL(urlStr);
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                Network activeNet = cm.getActiveNetwork();
                if (activeNet != null) {
                    return (HttpURLConnection) activeNet.openConnection(url);
                }
            }
        } catch (Exception ignored) {}
        return (HttpURLConnection) url.openConnection();
    }

    /**
     * Real Google OAuth 2.0 PKCE Login + Google Drive scope directly on Android via RFC-8252 loopback!
     */
    @PluginMethod
    public void googleAuthLogin(PluginCall call) {
        final String clientId = BuildConfig.GOOGLE_CLIENT_ID;
        final String clientSecret = BuildConfig.GOOGLE_CLIENT_SECRET;
        if (clientId == null || clientId.trim().isEmpty()) {
            call.reject("Google OAuth Client ID is not configured in this build.");
            return;
        }

        closeActiveSocket();

        new Thread(() -> {
            ServerSocket server = null;
            try {
                byte[] rand = new byte[32];
                new SecureRandom().nextBytes(rand);
                String verifier = base64Url(rand);
                byte[] digest = MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.UTF_8));
                String challenge = base64Url(digest);

                byte[] stBytes = new byte[16];
                new SecureRandom().nextBytes(stBytes);
                String state = base64Url(stBytes);

                server = new ServerSocket(0, 5, InetAddress.getByName("127.0.0.1"));
                server.setSoTimeout(180000);
                activeOAuthSocket = server;
                int port = server.getLocalPort();
                String redirectUri = "http://127.0.0.1:" + port + "/oauth2callback";

                String scopes = "openid email profile https://www.googleapis.com/auth/drive.file";
                String authUrl = "https://accounts.google.com/o/oauth2/v2/auth"
                        + "?client_id=" + URLEncoder.encode(clientId, "UTF-8")
                        + "&redirect_uri=" + URLEncoder.encode(redirectUri, "UTF-8")
                        + "&response_type=code"
                        + "&scope=" + URLEncoder.encode(scopes, "UTF-8")
                        + "&access_type=offline"
                        + "&prompt=consent"
                        + "&state=" + URLEncoder.encode(state, "UTF-8")
                        + "&code_challenge=" + URLEncoder.encode(challenge, "UTF-8")
                        + "&code_challenge_method=S256";

                getActivity().runOnUiThread(() -> {
                    Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(authUrl));
                    browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(browserIntent);
                });

                String authCode = null;
                String authErr = null;

                while (authCode == null && authErr == null) {
                    Socket sock = server.accept();
                    try {
                        BufferedReader reader = new BufferedReader(new InputStreamReader(sock.getInputStream(), StandardCharsets.UTF_8));
                        String reqLine = reader.readLine();
                        if (reqLine == null) {
                            sock.close();
                            continue;
                        }
                        String[] parts = reqLine.split(" ");
                        String pathAndQuery = parts.length > 1 ? parts[1] : "/";
                        if (!pathAndQuery.startsWith("/oauth2callback")) {
                            OutputStream os = sock.getOutputStream();
                            os.write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n".getBytes(StandardCharsets.UTF_8));
                            os.flush();
                            sock.close();
                            continue;
                        }

                        int qIdx = pathAndQuery.indexOf('?');
                        Map<String, String> params = qIdx >= 0 ? parseQuery(pathAndQuery.substring(qIdx + 1)) : new HashMap<>();
                        String returnedState = params.get("state");
                        if (params.containsKey("error")) {
                            authErr = "Google Sign-In cancelled: " + params.get("error");
                        } else if (!state.equals(returnedState)) {
                            authErr = "OAuth state mismatch. Please try again.";
                        } else {
                            authCode = params.get("code");
                        }

                        String html = authErr == null
                                ? "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'></head><body style='background:#050508;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center;margin:0;padding:24px'><div><h2 style='color:#a78bfa;margin-bottom:8px'>SpendTrace Connected!</h2><p style='color:#cbd5e1;font-size:14px;margin-bottom:20px'>Returning to SpendTrace...</p><a href='spendtrace://oauth-done' style='display:inline-block;padding:12px 24px;border-radius:14px;background:#f8fafc;color:#07080b;font-weight:700;text-decoration:none;font-size:14px'>Open SpendTrace</a></div><script>setTimeout(function(){window.location.href='spendtrace://oauth-done';},180);</script></body></html>"
                                : "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'></head><body style='background:#050508;color:#fb7185;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center;margin:0;padding:24px'><div><h2>Sign-In Cancelled</h2><p style='color:#cbd5e1'>Return to SpendTrace.</p><a href='spendtrace://oauth-done' style='display:inline-block;margin-top:16px;padding:10px 20px;border-radius:12px;background:#1e2028;color:#fff;text-decoration:none'>Back to App</a></div></body></html>";
                        byte[] htmlBytes = html.getBytes(StandardCharsets.UTF_8);
                        OutputStream os = sock.getOutputStream();
                        String header = "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + htmlBytes.length + "\r\nConnection: close\r\n\r\n";
                        os.write(header.getBytes(StandardCharsets.UTF_8));
                        os.write(htmlBytes);
                        os.flush();
                        sock.close();
                    } catch (Exception e) {
                        try { sock.close(); } catch (Exception ignored) {}
                        throw e;
                    }
                }

                closeActiveSocket();

                // Wait until MainActivity returns to foreground so Android/OxygenOS unfreezes app DNS & networking!
                MainActivity.waitUntilResumed(25000);
                try { Thread.sleep(250); } catch (InterruptedException ignored) {}

                if (authErr != null || authCode == null) {
                    call.reject(authErr != null ? authErr : "No authorization code received.");
                    return;
                }

                // Exchange code for tokens (with retry on transient DNS/network wake)
                StringBuilder form = new StringBuilder();
                form.append("code=").append(URLEncoder.encode(authCode, "UTF-8"));
                form.append("&client_id=").append(URLEncoder.encode(clientId, "UTF-8"));
                if (clientSecret != null && !clientSecret.trim().isEmpty()) {
                    form.append("&client_secret=").append(URLEncoder.encode(clientSecret, "UTF-8"));
                }
                form.append("&redirect_uri=").append(URLEncoder.encode(redirectUri, "UTF-8"));
                form.append("&grant_type=authorization_code");
                form.append("&code_verifier=").append(URLEncoder.encode(verifier, "UTF-8"));
                byte[] formBytes = form.toString().getBytes(StandardCharsets.UTF_8);

                JSONObject tokenJson = null;
                Exception lastNetErr = null;
                for (int attempt = 0; attempt < 6; attempt++) {
                    try {
                        HttpURLConnection tokenConn = openActiveConnection("https://oauth2.googleapis.com/token");
                        tokenConn.setRequestMethod("POST");
                        tokenConn.setConnectTimeout(15000);
                        tokenConn.setReadTimeout(15000);
                        tokenConn.setDoOutput(true);
                        tokenConn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                        try (OutputStream os = tokenConn.getOutputStream()) {
                            os.write(formBytes);
                        }
                        int codeStatus = tokenConn.getResponseCode();
                        String tokenRaw = readStream(codeStatus >= 200 && codeStatus < 300 ? tokenConn.getInputStream() : tokenConn.getErrorStream());
                        if (codeStatus < 200 || codeStatus >= 300) {
                            call.reject("Token exchange failed (" + codeStatus + "): " + tokenRaw);
                            return;
                        }
                        tokenJson = new JSONObject(tokenRaw);
                        break;
                    } catch (java.net.UnknownHostException | java.net.SocketException netEx) {
                        lastNetErr = netEx;
                        try { Thread.sleep(700); } catch (InterruptedException ignored) {}
                    }
                }
                if (tokenJson == null) {
                    throw (lastNetErr != null ? lastNetErr : new Exception("Could not reach Google OAuth server."));
                }

                String accessToken = tokenJson.getString("access_token");
                String refreshToken = tokenJson.optString("refresh_token", "");
                long expiresIn = tokenJson.optLong("expires_in", 3500);

                // Fetch Google user profile
                HttpURLConnection userConn = openActiveConnection("https://www.googleapis.com/oauth2/v2/userinfo");
                userConn.setConnectTimeout(15000);
                userConn.setReadTimeout(15000);
                userConn.setRequestProperty("Authorization", "Bearer " + accessToken);
                String userRaw = readStream(userConn.getInputStream());
                JSONObject userJson = new JSONObject(userRaw);

                JSObject res = new JSObject();
                res.put("accessToken", accessToken);
                res.put("refreshToken", refreshToken);
                res.put("expiresAt", System.currentTimeMillis() + (expiresIn * 1000L));
                res.put("id", userJson.optString("id", "google-user"));
                res.put("email", userJson.optString("email", ""));
                res.put("name", userJson.optString("name", userJson.optString("email", "SpendTrace User")));
                res.put("avatar", userJson.optString("picture", ""));
                call.resolve(res);
            } catch (Exception e) {
                closeActiveSocket();
                call.reject("Google Sign-In failed: " + e.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void cancelGoogleAuth(PluginCall call) {
        closeActiveSocket();
        call.resolve();
    }

    @PluginMethod
    public void refreshGoogleToken(PluginCall call) {
        String refreshToken = call.getString("refreshToken", "");
        String clientId = BuildConfig.GOOGLE_CLIENT_ID;
        String clientSecret = BuildConfig.GOOGLE_CLIENT_SECRET;
        if (refreshToken == null || refreshToken.isEmpty() || clientId == null || clientId.isEmpty()) {
            call.reject("Missing refresh token or Google client config.");
            return;
        }
        new Thread(() -> {
            try {
                StringBuilder form = new StringBuilder();
                form.append("refresh_token=").append(URLEncoder.encode(refreshToken, "UTF-8"));
                form.append("&client_id=").append(URLEncoder.encode(clientId, "UTF-8"));
                if (clientSecret != null && !clientSecret.trim().isEmpty()) {
                    form.append("&client_secret=").append(URLEncoder.encode(clientSecret, "UTF-8"));
                }
                form.append("&grant_type=refresh_token");

                HttpURLConnection conn = (HttpURLConnection) new URL("https://oauth2.googleapis.com/token").openConnection();
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(form.toString().getBytes(StandardCharsets.UTF_8));
                }
                int status = conn.getResponseCode();
                String raw = readStream(status >= 200 && status < 300 ? conn.getInputStream() : conn.getErrorStream());
                if (status < 200 || status >= 300) {
                    call.reject("Token refresh failed (" + status + ")");
                    return;
                }
                JSONObject json = new JSONObject(raw);
                JSObject ret = new JSObject();
                ret.put("accessToken", json.getString("access_token"));
                ret.put("expiresAt", System.currentTimeMillis() + (json.optLong("expires_in", 3500) * 1000L));
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Token refresh error: " + e.getMessage());
            }
        }).start();
    }

    /**
     * Native Android Print / Save as PDF — opens the Android PDF Print Preview so users can save real multi-page PDFs directly!
     */
    @PluginMethod
    public void printHtmlToPdf(PluginCall call) {
        String html = call.getString("html", "");
        String jobName = call.getString("jobName", "SpendTrace-Report");
        if (html == null || html.isEmpty()) {
            call.reject("Empty HTML content for PDF.");
            return;
        }

        getActivity().runOnUiThread(() -> {
            try {
                WebView webView = new WebView(getContext());
                activePrintWebView = webView;
                webView.getSettings().setJavaScriptEnabled(false);
                webView.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                        return false;
                    }

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        try {
                            PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                            if (pm == null) {
                                call.reject("Android PrintManager is unavailable.");
                                return;
                            }
                            PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(jobName);
                            PrintAttributes attrs = new PrintAttributes.Builder()
                                    .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                                    .build();
                            pm.print(jobName, adapter, attrs);
                            JSObject ret = new JSObject();
                            ret.put("ok", true);
                            ret.put("jobName", jobName);
                            call.resolve(ret);
                        } catch (Exception e) {
                            call.reject("Could not open PDF printer: " + e.getMessage());
                        }
                    }
                });
                webView.loadDataWithBaseURL(null, html, "text/HTML", "UTF-8", null);
            } catch (Exception e) {
                call.reject("PDF render error: " + e.getMessage());
            }
        });
    }

    /**
     * Saves CSV / JSON / HTML cleanly into Downloads AND opens the native Android Share sheet so downloads work reliably on Android!
     */
    @PluginMethod
    public void saveAndShareFile(PluginCall call) {
        String fileName = call.getString("fileName", "SpendTrace-Export.txt");
        String content = call.getString("content", "");
        String mimeType = call.getString("mimeType", "text/plain");
        boolean openShare = call.getBoolean("share", true);

        new Thread(() -> {
            try {
                byte[] bytes = content.getBytes(StandardCharsets.UTF_8);

                // 1. Save into public Downloads folder (Android 10+ MediaStore)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    try {
                        ContentValues values = new ContentValues();
                        values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                        values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/SpendTrace");
                        ContentResolver resolver = getContext().getContentResolver();
                        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                        if (uri != null) {
                            try (OutputStream os = resolver.openOutputStream(uri)) {
                                if (os != null) os.write(bytes);
                            }
                        }
                    } catch (Exception ignored) {}
                }

                // 2. Also write into cache dir & share via FileProvider
                File exportDir = new File(getContext().getCacheDir(), "exports");
                if (!exportDir.exists()) exportDir.mkdirs();
                File outFile = new File(exportDir, fileName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                }

                if (openShare) {
                    getActivity().runOnUiThread(() -> {
                        try {
                            Uri shareUri = FileProvider.getUriForFile(
                                    getContext(),
                                    getContext().getPackageName() + ".fileprovider",
                                    outFile
                            );
                            Intent intent = new Intent(Intent.ACTION_SEND);
                            intent.setType(mimeType);
                            intent.putExtra(Intent.EXTRA_STREAM, shareUri);
                            intent.putExtra(Intent.EXTRA_SUBJECT, fileName);
                            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            getActivity().startActivity(Intent.createChooser(intent, "Save or Share " + fileName));
                        } catch (Exception ignored) {}
                    });
                }

                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("path", "Downloads/SpendTrace/" + fileName);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Export failed: " + e.getMessage());
            }
        }).start();
    }
}
