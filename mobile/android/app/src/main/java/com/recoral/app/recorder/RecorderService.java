package com.recoral.app.recorder;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Binder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import com.recoral.app.R;
import java.io.File;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;

// Owns the microphone from inside a real foreground service (startForeground +
// a persistent notification), which is the actual mechanism that keeps Android from
// suspending the recording once the app backgrounds or the screen locks. A plain
// recorder tied to the Activity/plugin lifecycle (what most drop-in Capacitor
// recorder plugins do) does not survive that, and defeats the point.
//
// Captures raw PCM with AudioRecord (not MediaRecorder, which never exposes the
// audio it captures) and tees every buffer to two places: FlacFileWriter, which
// writes the lossless .flac file (AAC was dropped 2026-12-04), and LiveTranscriber, for
// on-device live transcription. The file is the priority: if transcription can't
// load or falls behind, recording carries on unaffected.
public class RecorderService extends Service {

    public static final String CHANNEL_ID = "recoral_recording";
    private static final int NOTIFICATION_ID = 4201;

    public enum RecordingStatus {
        INACTIVE,
        RECORDING,
        PAUSED
    }

    public static class StopResult {

        public final String uri;
        public final long duration;
        public final List<LiveTranscriber.Segment> segments;

        public StopResult(String uri, long duration, List<LiveTranscriber.Segment> segments) {
            this.uri = uri;
            this.duration = duration;
            this.segments = segments;
        }
    }

    private final IBinder binder = new LocalBinder();
    private AudioRecord audioRecord;
    private FlacFileWriter writer;
    private LiveTranscriber transcriber;
    private LiveTranscriber.Listener transcriptListener;
    private volatile boolean transcriptionActive = false;

    // Raw audio for the live Voice graph, only set while that tab is open.
    public interface PcmTap {
        void onPcm(byte[] pcm, int length, int sampleRate);
    }

    private volatile PcmTap voiceTap;

    public void setVoiceTap(PcmTap tap) {
        voiceTap = tap;
    }

    public void setTranscriptionActive(boolean on) {
        transcriptionActive = on;
        LiveTranscriber t = transcriber;
        if (t != null) t.setActive(on);
    }
    private Thread captureThread;
    private volatile boolean capturing = false;
    private volatile boolean paused = false;
    private volatile double lastPeak = 0.0;
    private int captureSampleRate = 44100;
    private File outputFile;
    private RecordingStatus status = RecordingStatus.INACTIVE;
    private long recordingStartTime = 0L;
    private long pauseStartTime = 0L;
    private long accumulatedPauseDuration = 0L;

    // Ticks the notification's text with live elapsed time (e.g. "Recording: 0:23")
    // once a second while actually recording, so the persistent notification reads
    // as "this is actively happening" rather than a static, possibly-stale label.
    private final Handler tickerHandler = new Handler(Looper.getMainLooper());
    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            if (status != RecordingStatus.RECORDING) return;
            updateNotification("Recording: " + formatDuration(calculateDuration()));
            tickerHandler.postDelayed(this, 1000);
        }
    };

    public class LocalBinder extends Binder {

        public RecorderService getService() {
            return RecorderService.this;
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return binder;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_NOT_STICKY;
    }

    public void setTranscriptListener(LiveTranscriber.Listener listener) {
        this.transcriptListener = listener;
    }

    public void startRecording(int bitRate, int sampleRate, boolean liveTranscription) throws IOException {
        if (status != RecordingStatus.INACTIVE) {
            throw new IllegalStateException("Recording already in progress.");
        }

        createNotificationChannel();
        Notification notification = buildNotification("Recording…");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }

        // Internal app storage (not cache), so a locally-saved-but-not-yet-synced
        // recording survives OS storage pressure until the outbox actually uploads it.
        File outputDirectory = new File(getFilesDir(), "recordings");
        if (!outputDirectory.exists()) {
            //noinspection ResultOfMethodCallIgnored
            outputDirectory.mkdirs();
        }
        String fileName = "recording-" + new SimpleDateFormat("yyyyMMdd-HHmmss-SSS", Locale.US).format(new Date()) + ".flac";
        outputFile = new File(outputDirectory, fileName);

        captureSampleRate = sampleRate;
        int minBuffer = AudioRecord.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        if (minBuffer <= 0) {
            stopForegroundCompat();
            throw new IOException("Unsupported sample rate " + sampleRate);
        }
        int bufferBytes = Math.max(minBuffer * 2, sampleRate / 5 * 2); // >= 200ms
        try {
            //noinspection MissingPermission (RecorderPlugin checks RECORD_AUDIO before starting)
            audioRecord = new AudioRecord(MediaRecorder.AudioSource.MIC, sampleRate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, bufferBytes);
            if (audioRecord.getState() != AudioRecord.STATE_INITIALIZED) {
                throw new IOException("Microphone could not be opened.");
            }
            writer = new FlacFileWriter(outputFile, sampleRate);
            audioRecord.startRecording();
        } catch (IOException | RuntimeException ex) {
            releaseRecorder();
            deleteOutputFile();
            stopForegroundCompat();
            throw new IOException("Unable to start recording.", ex);
        }

        if (liveTranscription && transcriptListener != null) {
            transcriber = new LiveTranscriber(getAssets(), transcriptListener);
            if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
                transcriber.setDebugDump(new File(getCacheDir(), "debug-asr-16k.pcm"));
            }
            transcriber.setActive(transcriptionActive);
            transcriber.start();
        }

        capturing = true;
        paused = false;
        // 50ms per read: the live Voice graph shows each read, so this is
        // most of its delay. The writer and transcriber take any size.
        final int readBytes = sampleRate / 20 * 2;
        captureThread = new Thread(() -> captureLoop(readBytes), "recoral-capture");
        captureThread.setPriority(Thread.MAX_PRIORITY);
        captureThread.start();

        recordingStartTime = SystemClock.elapsedRealtime();
        accumulatedPauseDuration = 0;
        pauseStartTime = 0;
        status = RecordingStatus.RECORDING;
        tickerHandler.post(ticker);
    }

    private void captureLoop(int readBytes) {
        byte[] buffer = new byte[readBytes];
        java.io.InputStream debugInput = openDebugInput();
        while (capturing) {
            if (paused) {
                SystemClock.sleep(30);
                continue;
            }
            AudioRecord record = audioRecord;
            if (record == null) break;
            int n = record.read(buffer, 0, buffer.length);
            if (n <= 0 || paused || !capturing) continue;
            if (debugInput != null) n = readDebugInput(debugInput, buffer, n);
            try {
                writer.write(buffer, n);
            } catch (IOException ex) {
                // Disk full or the like: keep capturing (the live transcript
                // still works), stop() then reports what was saved.
                android.util.Log.e("RecoralRecorder", "Failed to write audio", ex);
            }
            int peak = 0;
            for (int i = 0; i + 1 < n; i += 2) {
                int v = Math.abs((short) ((buffer[i] & 0xff) | (buffer[i + 1] << 8)));
                if (v > peak) peak = v;
            }
            lastPeak = Math.min(1.0, peak / 32767.0);
            LiveTranscriber t = transcriber;
            if (t != null) t.feedPcm16(buffer, n, captureSampleRate);
            PcmTap tap = voiceTap;
            if (tap != null) tap.onPcm(buffer, n, captureSampleRate);
        }
    }

    // Test hook, debuggable builds only: if files/debug-mic.pcm exists (raw
    // s16le mono at the capture sample rate), its audio replaces the mic's,
    // paced by the real mic reads so timing stays real. The Android emulator
    // can't reliably pass host audio into the guest mic, this is what lets
    // live transcription be tested there. Release builds never look for it.
    private java.io.InputStream openDebugInput() {
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) == 0) return null;
        File file = new File(getFilesDir(), "debug-mic.pcm");
        if (!file.exists()) return null;
        try {
            android.util.Log.w("RecoralRecorder", "DEBUG: feeding " + file + " instead of the microphone");
            return new java.io.BufferedInputStream(new java.io.FileInputStream(file));
        } catch (IOException ex) {
            return null;
        }
    }

    private int readDebugInput(java.io.InputStream input, byte[] buffer, int n) {
        try {
            int got = 0;
            while (got < n) {
                int r = input.read(buffer, got, n - got);
                if (r < 0) break;
                got += r;
            }
            for (int i = got; i < n; i++) buffer[i] = 0; // silence once the file ends
        } catch (IOException ignored) {}
        return n;
    }

    // Stops capture and waits for the capture thread to hand back its last buffer,
    // so nothing writes to the encoder while it's being finished.
    private void stopCapture() {
        capturing = false;
        if (audioRecord != null) {
            try {
                audioRecord.stop();
            } catch (IllegalStateException ignored) {}
        }
        if (captureThread != null) {
            try {
                captureThread.join(2000);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
            captureThread = null;
        }
    }

    public void pauseRecording() {
        if (status != RecordingStatus.RECORDING || audioRecord == null) {
            throw new IllegalStateException("No active recording to pause.");
        }
        // Actually releases the mic while paused (stop, not just discard), so the
        // OS privacy indicator goes away too, same as MediaRecorder.pause() did.
        paused = true;
        try {
            audioRecord.stop();
        } catch (IllegalStateException ignored) {}
        pauseStartTime = SystemClock.elapsedRealtime();
        status = RecordingStatus.PAUSED;
        tickerHandler.removeCallbacks(ticker);
        updateNotification("Paused");
    }

    public void resumeRecording() {
        if (status != RecordingStatus.PAUSED || audioRecord == null) {
            throw new IllegalStateException("No paused recording to resume.");
        }
        audioRecord.startRecording();
        paused = false;
        if (pauseStartTime > 0) {
            accumulatedPauseDuration += SystemClock.elapsedRealtime() - pauseStartTime;
        }
        pauseStartTime = 0;
        status = RecordingStatus.RECORDING;
        tickerHandler.post(ticker);
    }

    public StopResult stopRecording() {
        voiceTap = null;
        transcriptionActive = false;
        if (status == RecordingStatus.INACTIVE || audioRecord == null) {
            throw new IllegalStateException("No active recording to stop.");
        }
        long duration = calculateDuration();
        stopCapture();
        boolean ok = writer.finish();
        writer = null;
        // Bounded wait for the last phrase to be transcribed: the file is
        // already safe on disk at this point, a slow device just gets a
        // slightly shorter live transcript rather than a stuck stop button.
        List<LiveTranscriber.Segment> segments = transcriber != null ? transcriber.finish(8000) : Collections.emptyList();
        transcriber = null;
        if (!ok) {
            deleteOutputFile();
            releaseRecorder();
            stopForegroundCompat();
            stopSelf();
            throw new IllegalStateException("Recording was too short to save.");
        }

        String uri = outputFile != null ? Uri.fromFile(outputFile).toString() : "";
        releaseRecorder();
        stopForegroundCompat();
        stopSelf();
        return new StopResult(uri, duration, segments);
    }

    public void cancelRecording() {
        voiceTap = null;
        transcriptionActive = false;
        stopCapture();
        if (writer != null) {
            writer.abort();
            writer = null;
        }
        if (transcriber != null) {
            transcriber.finish(0);
            transcriber = null;
        }
        deleteOutputFile();
        releaseRecorder();
        stopForegroundCompat();
        stopSelf();
    }

    public RecordingStatus getStatus() {
        return status;
    }

    public double getCurrentAmplitude() {
        if (audioRecord == null || status != RecordingStatus.RECORDING) {
            return 0.0;
        }
        return lastPeak;
    }

    private String formatDuration(long millis) {
        long totalSeconds = millis / 1000;
        long minutes = totalSeconds / 60;
        long seconds = totalSeconds % 60;
        return String.format(Locale.US, "%d:%02d", minutes, seconds);
    }

    private long calculateDuration() {
        long endTime = SystemClock.elapsedRealtime();
        if (pauseStartTime > 0) {
            accumulatedPauseDuration += endTime - pauseStartTime;
        }
        return Math.max(endTime - recordingStartTime - accumulatedPauseDuration, 0);
    }

    private void releaseRecorder() {
        tickerHandler.removeCallbacks(ticker);
        capturing = false;
        if (audioRecord != null) {
            try {
                audioRecord.stop();
            } catch (IllegalStateException ignored) {}
            audioRecord.release();
        }
        audioRecord = null;
        if (writer != null) {
            writer.abort();
            writer = null;
        }
        lastPeak = 0.0;
        paused = false;
        status = RecordingStatus.INACTIVE;
        recordingStartTime = 0;
        pauseStartTime = 0;
        accumulatedPauseDuration = 0;
    }

    private void deleteOutputFile() {
        if (outputFile != null && outputFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            outputFile.delete();
        }
        outputFile = null;
    }

    private void stopForegroundCompat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(Service.STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = getSystemService(NotificationManager.class);
            NotificationChannel existing = manager.getNotificationChannel(CHANNEL_ID);
            if (existing == null) {
                NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Recording", NotificationManager.IMPORTANCE_LOW);
                channel.setDescription("Shown while recoral is recording audio.");
                manager.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildNotification(String text) {
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("recoral")
            .setContentText(text)
            .setSmallIcon(R.drawable.ic_notification)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
    }

    private void updateNotification(String text) {
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.notify(NOTIFICATION_ID, buildNotification(text));
    }

    @Override
    public void onDestroy() {
        stopCapture();
        if (transcriber != null) {
            transcriber.finish(0);
            transcriber = null;
        }
        releaseRecorder();
        super.onDestroy();
    }
}
