package com.recoral.app.downloads;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.widget.Toast;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

// "Download" on the phone: copies a file the app already has (an export
// fetched into the cache, or the recording's own local file) into the
// phone's public Downloads folder, where the Files app and other apps see
// it. Android 10+ goes through MediaStore (no storage permission needed);
// older versions write the file directly (WRITE_EXTERNAL_STORAGE, which the
// manifest only requests up to API 28).
@CapacitorPlugin(name = "Downloads")
public class DownloadsPlugin extends Plugin {

    @PluginMethod
    public void save(PluginCall call) {
        String path = call.getString("path");
        String name = call.getString("name");
        String mime = call.getString("mime", "application/octet-stream");
        if (path == null || name == null) {
            call.reject("path and name are required");
            return;
        }
        File source = new File(path.startsWith("file://") ? Uri.parse(path).getPath() : path);
        if (!source.exists()) {
            call.reject("File not found");
            return;
        }
        // Disk IO off the plugin thread's caller; recordings can be large.
        new Thread(() -> {
            try {
                String savedName = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                        ? saveWithMediaStore(source, name, mime)
                        : saveLegacy(source, name);
                getActivity().runOnUiThread(() ->
                        Toast.makeText(getContext(), "Saved to Downloads: " + savedName, Toast.LENGTH_SHORT).show());
                JSObject ret = new JSObject();
                ret.put("name", savedName);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Couldn't save to Downloads: " + e.getMessage(), e);
            }
        }, "save-to-downloads").start();
    }

    private String saveWithMediaStore(File source, String name, String mime) throws Exception {
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, name);
        values.put(MediaStore.Downloads.MIME_TYPE, mime);
        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        values.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new Exception("MediaStore insert failed");
        try (InputStream in = new FileInputStream(source); OutputStream out = resolver.openOutputStream(uri)) {
            if (out == null) throw new Exception("Couldn't open output");
            copy(in, out);
        } catch (Exception e) {
            resolver.delete(uri, null, null);
            throw e;
        }
        values.clear();
        values.put(MediaStore.Downloads.IS_PENDING, 0);
        resolver.update(uri, values, null, null);
        // MediaStore may have renamed it ("name (1).m4a") if it already existed.
        String finalName = name;
        try (android.database.Cursor c = resolver.query(uri, new String[] { MediaStore.Downloads.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) finalName = c.getString(0);
        }
        return finalName;
    }

    private String saveLegacy(File source, String name) throws Exception {
        File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        if (!dir.exists() && !dir.mkdirs()) throw new Exception("No Downloads folder");
        File target = new File(dir, name);
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        String ext = dot > 0 ? name.substring(dot) : "";
        for (int i = 1; target.exists(); i++) target = new File(dir, base + " (" + i + ")" + ext);
        try (InputStream in = new FileInputStream(source); OutputStream out = new FileOutputStream(target)) {
            copy(in, out);
        }
        return target.getName();
    }

    private static void copy(InputStream in, OutputStream out) throws Exception {
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
    }
}
