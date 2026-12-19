package com.rais.saku;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class MainActivity extends Activity {

    private static final int FILE_CHOOSER_REQ = 1001;
    private static final int SAVE_REQ = 1002;
    private static final int OPEN_REQ = 1003;
    private static final int NOTIF_REQ = 1004;
    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private String picked;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        web.addJavascriptInterface(new Bridge(), "SakuNative");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) {
                    fileCallback.onReceiveValue(null);
                }
                fileCallback = callback;
                Intent intent = params.createIntent();
                try {
                    startActivityForResult(intent, FILE_CHOOSER_REQ);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });
        setContentView(web);
        // A WebViewClient must be attached or in-page file:// navigations never commit.
        web.setWebViewClient(new android.webkit.WebViewClient());
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        // Always load onboarding; it redirects to the dashboard itself when already onboarded.
        // Restoring a saved WebView state yields a permanently blank screen after process death.
        web.loadUrl("file:///android_asset/01-onboarding/Onboarding.html");
    }

    /** Backup/restore bridge: the WebView cannot pick a save location on its own. */
    private class Bridge {
        @JavascriptInterface
        public void save(final String name, final String mime, final String content) {
            runOnUiThread(new Runnable() {
                public void run() {
                    startSave(name, mime, content);
                }
            });
        }

        @JavascriptInterface
        public void pick() {
            runOnUiThread(new Runnable() {
                public void run() {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    startActivityForResult(i, OPEN_REQ);
                }
            });
        }

        @JavascriptInterface
        public String takePicked() {
            String text = picked;
            picked = null;
            return text;
        }

        @JavascriptInterface
        public void writeAuto(final String json) {
            try {
                FileOutputStream out = new FileOutputStream(autoFile());
                out.write(json.getBytes("UTF-8"));
                out.close();
            } catch (Exception ignored) {
                // An auto backup that fails must never break normal app usage.
            }
        }

        @JavascriptInterface
        public String readAuto() {
            try {
                if (!autoFile().exists()) return null;
                return new String(readAll(new FileInputStream(autoFile())), "UTF-8");
            } catch (Exception e) {
                return null;
            }
        }

        @JavascriptInterface
        public boolean hasAuto() {
            return autoFile().exists();
        }

        @JavascriptInterface
        public boolean notificationsGranted() {
            return ReminderScheduler.granted(MainActivity.this);
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(new Runnable() {
                public void run() {
                    if (android.os.Build.VERSION.SDK_INT >= 33 && !ReminderScheduler.granted(MainActivity.this)) {
                        requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, NOTIF_REQ);
                    } else {
                        callJs("window.SakuNotifications&&SakuNotifications.onPermissionResult(" + ReminderScheduler.granted(MainActivity.this) + ")");
                    }
                }
            });
        }

        @JavascriptInterface
        public void scheduleReminders(String json) {
            ReminderScheduler.schedulePlan(getApplicationContext(), json);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == NOTIF_REQ) {
            callJs("window.SakuNotifications&&SakuNotifications.onPermissionResult(" + ReminderScheduler.granted(this) + ")");
        }
    }

    private File autoFile() {
        return new File(getFilesDir(), "saku-autobackup.json");
    }

    private void startSave(String name, String mime, String content) {
        File tmp = new File(getCacheDir(), "saku-export.tmp");
        try {
            FileOutputStream out = new FileOutputStream(tmp);
            out.write(content.getBytes("UTF-8"));
            out.close();
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType(mime);
            i.putExtra(Intent.EXTRA_TITLE, name);
            startActivityForResult(i, SAVE_REQ);
        } catch (Exception e) {
            tmp.delete();
            callJs("window.SakuBackup&&SakuBackup.onSaveResult(false)");
        }
    }

    private void callJs(String js) {
        web.evaluateJavascript(js, null);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQ && fileCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            fileCallback.onReceiveValue(results);
            fileCallback = null;
            return;
        }
        if (requestCode == SAVE_REQ) {
            File tmp = new File(getCacheDir(), "saku-export.tmp");
            boolean ok = false;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                OutputStream out = null;
                try {
                    out = getContentResolver().openOutputStream(data.getData());
                    out.write(readAll(new FileInputStream(tmp)));
                    ok = true;
                } catch (Exception ignored) {
                    // Falls through to the failure callback below.
                } finally {
                    try {
                        if (out != null) out.close();
                    } catch (Exception ignored) {
                    }
                }
            }
            tmp.delete();
            callJs("window.SakuBackup&&SakuBackup.onSaveResult(" + ok + ")");
            return;
        }
        if (requestCode == OPEN_REQ) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                try {
                    InputStream in = getContentResolver().openInputStream(data.getData());
                    picked = new String(readAll(in), "UTF-8");
                } catch (Exception e) {
                    picked = null;
                }
                callJs("window.SakuBackup&&SakuBackup.onPicked()");
            } else {
                callJs("window.SakuBackup&&SakuBackup.onPickedCancel()");
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    private static byte[] readAll(InputStream in) throws Exception {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        int n;
        while ((n = in.read(chunk)) > 0) {
            buf.write(chunk, 0, n);
        }
        in.close();
        return buf.toByteArray();
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
