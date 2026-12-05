package com.recoral.app;

import android.os.Bundle;
import android.os.Process;
import android.os.SystemClock;
import android.util.Log;
import java.net.URLConnection;
import com.getcapacitor.BridgeActivity;
import com.recoral.app.localdb.LocalDbPlugin;
import com.recoral.app.playback.PlaybackPlugin;
import com.recoral.app.recorder.RecorderPlugin;
import com.recoral.app.systemcolor.SystemColorPlugin;

public class MainActivity extends BridgeActivity {

    // Startup timing marks read by tools/startup-bench.sh, as absolute epoch
    // millis so they line up with the web side's [startup] console marks.
    private static void startupMark(String name, long epochMillis) {
        Log.i("RecoralStartup", "[startup] " + name + " " + epochMillis);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        long now = System.currentTimeMillis();
        startupMark("process-start", now - (SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime()));
        startupMark("activity-create", now);
        // Capacitor's local asset server calls URLConnection.guessContentTypeFromName
        // for every JS/CSS file it serves, and the very first call builds the
        // platform MIME table, which measured ~265ms on the emulator. Both the
        // main bundle and the stylesheet requests sat blocked on it, delaying
        // the first script by that much. Building it here on a background
        // thread overlaps it with WebView creation instead.
        new Thread(() -> URLConnection.guessContentTypeFromName("index.js"), "mime-warmup").start();
        registerPlugin(RecorderPlugin.class);
        registerPlugin(SystemColorPlugin.class);
        registerPlugin(PlaybackPlugin.class);
        registerPlugin(LocalDbPlugin.class);
        registerPlugin(com.recoral.app.downloads.DownloadsPlugin.class);
        super.onCreate(savedInstanceState);
        // A long press on a link or image would otherwise start Chromium's
        // own link drag / context menu (a grey "http://localhost/..." ghost),
        // which gives away that this is a web page. Swallow it everywhere
        // except text fields, where long press still selects text. Touch
        // events still reach the page, so the app's own hold-to-select works.
        android.webkit.WebView webView = getBridge().getWebView();
        webView.setOnLongClickListener(v -> {
            int type = webView.getHitTestResult().getType();
            return type != android.webkit.WebView.HitTestResult.EDIT_TEXT_TYPE;
        });
        startupMark("bridge-created", System.currentTimeMillis());
    }
}
