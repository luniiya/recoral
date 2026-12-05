package com.recoral.app.recorder;

import android.Manifest;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.Build;
import android.os.IBinder;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

// JS-facing side of the custom foreground-service recorder. Binds to
// RecorderService (which does the actual recording) and forwards calls to it,
// same start/stop/pause/resume/permission/amplitude shape as a typical
// Capacitor audio recorder plugin so the web layer doesn't need to know this
// is a hand-written plugin rather than an installed package.
@CapacitorPlugin(
    name = "RecoralRecorder",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }),
        // Android 13+ requires this at runtime for the foreground-service
        // notification to actually be visible; without it the service still
        // runs (recording isn't blocked) but silently, with no indicator.
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }),
    }
)
public class RecorderPlugin extends com.getcapacitor.Plugin {

    private RecorderService service;

    // Live transcription results, forwarded to JS as they're produced.
    // "liveTranscript" carries one segment (isFinal=false is an in-progress
    // guess that the next event for the same speech will replace),
    // "liveTranscriptStatus" says whether the on-device model is usable.
    private final LiveTranscriber.Listener transcriptListener = new LiveTranscriber.Listener() {
        @Override
        public void onStatus(String status) {
            JSObject data = new JSObject();
            data.put("status", status);
            notifyListeners("liveTranscriptStatus", data);
        }

        @Override
        public void onSegment(boolean isFinal, LiveTranscriber.Segment segment) {
            JSObject data = segmentToJs(segment);
            data.put("isFinal", isFinal);
            notifyListeners("liveTranscript", data);
        }
    };

    private static JSObject segmentToJs(LiveTranscriber.Segment segment) {
        JSObject data = new JSObject();
        data.put("text", segment.text);
        data.put("startMs", segment.startMs);
        data.put("endMs", segment.endMs);
        data.put("lang", segment.lang);
        return data;
    }
    private boolean bound = false;
    private PluginCall pendingStartCall;

    private final ServiceConnection connection = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder binder) {
            service = ((RecorderService.LocalBinder) binder).getService();
            service.setTranscriptListener(transcriptListener);
            bound = true;
            if (pendingStartCall != null) {
                PluginCall call = pendingStartCall;
                pendingStartCall = null;
                completeStart(call);
            }
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
            service = null;
            bound = false;
        }
    };

    @PluginMethod
    public void startRecording(PluginCall call) {
        if (!ensurePermission(call)) return;
        beginStart(call);
    }

    @PermissionCallback
    private void permissionStartCallback(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("Microphone permission not granted.");
            return;
        }
        // Notification permission is best-effort: recording still works
        // without it, just invisibly (matches real Android behavior), so a
        // denial there shouldn't block starting.
        beginStart(call);
    }

    private boolean ensurePermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            return true;
        }
        requestPermissionForAliases(new String[] { "microphone", "notifications" }, call, "permissionStartCallback");
        return false;
    }

    private void beginStart(PluginCall call) {
        Intent intent = new Intent(getContext(), RecorderService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getContext().startForegroundService(intent);
        } else {
            getContext().startService(intent);
        }

        if (bound && service != null) {
            completeStart(call);
            return;
        }

        pendingStartCall = call;
        getContext().bindService(intent, connection, Context.BIND_AUTO_CREATE);
    }

    private void completeStart(PluginCall call) {
        try {
            int bitRate = call.getInt("bitRate", 192000);
            int sampleRate = call.getInt("sampleRate", 44100);
            boolean liveTranscription = call.getBoolean("liveTranscription", false);
            service.setTranscriptListener(transcriptListener);
            service.startRecording(bitRate, sampleRate, liveTranscription);
            call.resolve();
        } catch (Exception ex) {
            call.reject("Unable to start recording.", ex);
        }
    }

    @PluginMethod
    public void pauseRecording(PluginCall call) {
        if (service == null) {
            call.reject("No active recording to pause.");
            return;
        }
        try {
            service.pauseRecording();
            call.resolve();
        } catch (Exception ex) {
            call.reject("Failed to pause recording.", ex);
        }
    }

    @PluginMethod
    public void resumeRecording(PluginCall call) {
        if (service == null) {
            call.reject("No paused recording to resume.");
            return;
        }
        try {
            service.resumeRecording();
            call.resolve();
        } catch (Exception ex) {
            call.reject("Failed to resume recording.", ex);
        }
    }

    // Retranscribe on the phone: one file job at a time, on its own thread
    // (it takes about as long as Whisper needs for the whole recording).
    private final java.util.concurrent.atomic.AtomicBoolean fileJobCancelled = new java.util.concurrent.atomic.AtomicBoolean(false);
    private volatile boolean fileJobRunning = false;

    @PluginMethod
    public void transcribeFile(PluginCall call) {
        String path = call.getString("path");
        if (path == null || path.isEmpty()) {
            call.reject("A file path is required.");
            return;
        }
        if (fileJobRunning) {
            call.reject("Another recording is already being transcribed on this phone.");
            return;
        }
        String filePath = path.startsWith("file:") ? android.net.Uri.parse(path).getPath() : path;
        java.io.File file = new java.io.File(filePath);
        if (!file.exists()) {
            call.reject("The recording's audio isn't on this phone.");
            return;
        }
        fileJobRunning = true;
        fileJobCancelled.set(false);
        call.setKeepAlive(false);
        new Thread(
            () -> {
                long[] lastSent = { 0 };
                try {
                    java.util.List<LiveTranscriber.Segment> result = FileTranscriber.transcribe(
                        getContext().getAssets(),
                        file,
                        fraction -> {
                            long now = System.currentTimeMillis();
                            if (now - lastSent[0] < 250 && fraction < 1.0) return;
                            lastSent[0] = now;
                            JSObject data = new JSObject();
                            data.put("progress", fraction);
                            notifyListeners("fileTranscriptProgress", data);
                        },
                        fileJobCancelled
                    );
                    JSObject ret = new JSObject();
                    JSArray segments = new JSArray();
                    StringBuilder transcript = new StringBuilder();
                    for (LiveTranscriber.Segment segment : result) {
                        segments.put(segmentToJs(segment));
                        String text = segment.text.trim();
                        if (text.isEmpty()) continue;
                        if (transcript.length() > 0) transcript.append(' ');
                        transcript.append(text);
                    }
                    ret.put("segments", segments);
                    ret.put("transcript", transcript.toString());
                    call.resolve(ret);
                } catch (java.io.IOException ex) {
                    call.reject(ex.getMessage() != null ? ex.getMessage() : "Transcription failed.");
                } catch (Throwable ex) {
                    call.reject("Transcription failed.");
                } finally {
                    fileJobRunning = false;
                }
            },
            "recoral-file-transcribe"
        ).start();
    }

    @PluginMethod
    public void cancelFileTranscription(PluginCall call) {
        fileJobCancelled.set(true);
        call.resolve();
    }

    @PluginMethod
    public void stopRecording(PluginCall call) {
        if (service == null) {
            call.reject("No active recording to stop.");
            return;
        }
        try {
            RecorderService.StopResult result = service.stopRecording();
            JSObject ret = new JSObject();
            ret.put("uri", result.uri);
            ret.put("duration", result.duration);
            ret.put("mimeType", "audio/flac");
            JSArray segments = new JSArray();
            StringBuilder transcript = new StringBuilder();
            for (LiveTranscriber.Segment segment : result.segments) {
                segments.put(segmentToJs(segment));
                if (transcript.length() > 0) transcript.append(' ');
                transcript.append(segment.text);
            }
            ret.put("segments", segments);
            ret.put("transcript", transcript.toString());
            call.resolve(ret);
            unbindIfBound();
        } catch (Exception ex) {
            call.reject("Failed to stop recording cleanly.", ex);
        }
    }

    @PluginMethod
    public void cancelRecording(PluginCall call) {
        if (service != null) {
            service.cancelRecording();
            unbindIfBound();
        }
        call.resolve();
    }

    @PluginMethod
    public void getRecordingStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("status", service != null ? service.getStatus().name() : "INACTIVE");
        call.resolve(ret);
    }

    // Whisper only runs while the Transcription tab is open (see
    // LiveTranscriber.setActive), it catches up when opened.
    @PluginMethod
    public void setTranscriptionActive(PluginCall call) {
        if (service != null) service.setTranscriptionActive(Boolean.TRUE.equals(call.getBoolean("active", false)));
        call.resolve();
    }

    // Streams the mic audio to JS as "voicePcm" events (base64 16-bit mono,
    // ~11-16 kHz) for the live Voice graph, only while that tab is open.
    // Averaged down by an integer factor first: 4x less to send, and voice
    // analysis only needs up to ~5.5 kHz.
    @PluginMethod
    public void setLiveVoice(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        if (service != null) {
            service.setVoiceTap(on ? (pcm, length, rate) -> {
                int k = Math.max(1, Math.round(rate / 11025f));
                int n = length / 2 / k;
                if (n == 0) return;
                byte[] out = new byte[n * 2];
                for (int o = 0; o < n; o++) {
                    int sum = 0;
                    for (int j = 0; j < k; j++) {
                        int i = (o * k + j) * 2;
                        sum += (short) ((pcm[i] & 0xff) | (pcm[i + 1] << 8));
                    }
                    int v = sum / k;
                    out[2 * o] = (byte) v;
                    out[2 * o + 1] = (byte) (v >> 8);
                }
                JSObject data = new JSObject();
                data.put("rate", rate / k);
                data.put("data", android.util.Base64.encodeToString(out, android.util.Base64.NO_WRAP));
                notifyListeners("voicePcm", data);
            } : null);
        }
        call.resolve();
    }

    @PluginMethod
    public void getCurrentAmplitude(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("value", service != null ? service.getCurrentAmplitude() : 0.0);
        call.resolve(ret);
    }

    @PluginMethod
    public void checkPermissions(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("recordAudio", toPermissionString(getPermissionState("microphone")));
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("recordAudio", "granted");
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("microphone", call, "microphoneRequestCallback");
    }

    @PermissionCallback
    private void microphoneRequestCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("recordAudio", toPermissionString(getPermissionState("microphone")));
        call.resolve(ret);
    }

    private void unbindIfBound() {
        if (bound) {
            getContext().unbindService(connection);
            bound = false;
            service = null;
        }
    }

    private String toPermissionString(PermissionState state) {
        if (state == null) return "prompt";
        switch (state) {
            case GRANTED:
                return "granted";
            case DENIED:
                return "denied";
            case PROMPT_WITH_RATIONALE:
                return "prompt-with-rationale";
            default:
                return "prompt";
        }
    }
}
