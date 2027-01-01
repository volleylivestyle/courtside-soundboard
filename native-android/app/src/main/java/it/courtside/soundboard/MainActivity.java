package it.courtside.soundboard;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;

import java.io.OutputStream;
import java.util.ArrayList;

public class MainActivity extends Activity {
    private static final String TAG = "CourtSide";
    private static final int REQUEST_FILE_CHOOSER = 4318;
    private static final int NOTIFICATION_ID = 4319;
    private static final String ASSET_HOST = "appassets.androidplatform.net";

    private WebView webView;
    private ValueCallback<Uri[]> pendingFileCallback;
    private boolean playbackServiceStarted = false;
    private Uri exportUri;
    private OutputStream exportOutput;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        setVolumeControlStream(android.media.AudioManager.STREAM_MUSIC);
        applyImmersiveMode();

        webView = new WebView(this);
        webView.setBackgroundColor(0xFF0E1722);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setLoadsImagesAutomatically(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.addJavascriptInterface(new CourtSideBridge(), "CourtSideNative");

        WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (ASSET_HOST.equalsIgnoreCase(uri.getHost())) return false;
                if (request.isForMainFrame() && ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (ActivityNotFoundException error) {
                        Toast.makeText(MainActivity.this, "Nessuna app disponibile per aprire il collegamento.", Toast.LENGTH_SHORT).show();
                    }
                    return true;
                }
                return false;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
                if (pendingFileCallback != null) pendingFileCallback.onReceiveValue(null);
                pendingFileCallback = filePathCallback;
                try {
                    Intent chooser = fileChooserParams.createIntent();
                    if (fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        chooser.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    }
                    startActivityForResult(chooser, REQUEST_FILE_CHOOSER);
                    return true;
                } catch (Exception error) {
                    pendingFileCallback = null;
                    Toast.makeText(MainActivity.this, "Impossibile aprire il selettore file.", Toast.LENGTH_LONG).show();
                    return false;
                }
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                Log.d(TAG, consoleMessage.message() + " (" + consoleMessage.sourceId() + ":" + consoleMessage.lineNumber() + ")");
                return true;
            }
        });

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        webView.loadUrl("https://" + ASSET_HOST + "/assets/www/index.html");
    }

    private void applyImmersiveMode() {
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false);
            android.view.WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.hide(android.view.WindowInsets.Type.statusBars() | android.view.WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            int flags = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION;
            window.getDecorView().setSystemUiVisibility(flags);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyImmersiveMode();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_FILE_CHOOSER) return;
        if (pendingFileCallback == null) return;

        Uri[] results = null;
        if (resultCode == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                int count = data.getClipData().getItemCount();
                results = new Uri[count];
                for (int i = 0; i < count; i++) results[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) {
                results = new Uri[]{data.getData()};
            }
        }
        pendingFileCallback.onReceiveValue(results);
        pendingFileCallback = null;
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        String script = "(function(){"
                + "var m=document.querySelector('#modal-root .modal-close');if(m){m.click();return true;}"
                + "var c=document.querySelector('#menu-close');var menu=document.querySelector('#app-menu.open');if(menu&&c){c.click();return true;}"
                + "return false;})()";
        webView.evaluateJavascript(script, result -> {
            if (!"true".equals(result)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onDestroy() {
        if (pendingFileCallback != null) {
            pendingFileCallback.onReceiveValue(null);
            pendingFileCallback = null;
        }
        closeExport(false);
        if (webView != null) {
            webView.stopLoading();
            webView.removeJavascriptInterface("CourtSideNative");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private synchronized void closeExport(boolean publish) {
        try {
            if (exportOutput != null) exportOutput.close();
        } catch (Exception error) {
            Log.e(TAG, "Errore chiusura backup", error);
            publish = false;
        }
        exportOutput = null;
        if (exportUri != null) {
            if (publish) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                getContentResolver().update(exportUri, values, null, null);
            } else {
                getContentResolver().delete(exportUri, null, null);
            }
        }
        exportUri = null;
    }

    private final class CourtSideBridge {
        @android.webkit.JavascriptInterface
        public boolean isNativeApp() {
            return true;
        }

        @android.webkit.JavascriptInterface
        public void setPlaybackActive(boolean active) {
            runOnUiThread(() -> {
                if (active && !playbackServiceStarted) {
                    Intent intent = new Intent(MainActivity.this, PlaybackService.class);
                    intent.setAction(PlaybackService.ACTION_START);
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(intent);
                        else startService(intent);
                        playbackServiceStarted = true;
                    } catch (Exception error) {
                        Log.e(TAG, "Impossibile avviare il servizio audio", error);
                    }
                } else if (!active && playbackServiceStarted) {
                    stopService(new Intent(MainActivity.this, PlaybackService.class));
                    playbackServiceStarted = false;
                }
            });
        }

        @android.webkit.JavascriptInterface
        public synchronized boolean beginExport(String filename, String mimeType) {
            try {
                closeExport(false);
                String safeName = filename == null ? "courtside-backup.json" : filename.replaceAll("[^A-Za-z0-9._-]", "_");
                if (safeName.isEmpty()) safeName = "courtside-backup.json";
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType == null || mimeType.isEmpty() ? "application/octet-stream" : mimeType);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/CourtSide");
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                exportUri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (exportUri == null) return false;
                exportOutput = getContentResolver().openOutputStream(exportUri, "w");
                if (exportOutput == null) {
                    closeExport(false);
                    return false;
                }
                return true;
            } catch (Exception error) {
                Log.e(TAG, "Creazione backup non riuscita", error);
                closeExport(false);
                return false;
            }
        }

        @android.webkit.JavascriptInterface
        public synchronized boolean appendExportChunk(String base64Chunk) {
            try {
                if (exportOutput == null || base64Chunk == null) return false;
                exportOutput.write(Base64.decode(base64Chunk, Base64.DEFAULT));
                return true;
            } catch (Exception error) {
                Log.e(TAG, "Scrittura backup non riuscita", error);
                return false;
            }
        }

        @android.webkit.JavascriptInterface
        public synchronized boolean finishExport() {
            try {
                if (exportOutput == null || exportUri == null) return false;
                closeExport(true);
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Backup salvato in Download/CourtSide.", Toast.LENGTH_LONG).show());
                return true;
            } catch (Exception error) {
                Log.e(TAG, "Finalizzazione backup non riuscita", error);
                closeExport(false);
                return false;
            }
        }

        @android.webkit.JavascriptInterface
        public synchronized void cancelExport() {
            closeExport(false);
        }
    }
}
