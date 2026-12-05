package com.recoral.app.recorder;

import android.content.res.AssetManager;
import android.util.Log;
import com.k2fsa.sherpa.onnx.OfflineModelConfig;
import com.k2fsa.sherpa.onnx.OfflineRecognizer;
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig;
import com.k2fsa.sherpa.onnx.OfflineRecognizerResult;
import com.k2fsa.sherpa.onnx.OfflineStream;
import com.k2fsa.sherpa.onnx.OfflineWhisperModelConfig;
import com.k2fsa.sherpa.onnx.SileroVadModelConfig;
import com.k2fsa.sherpa.onnx.SpeechSegment;
import com.k2fsa.sherpa.onnx.Vad;
import com.k2fsa.sherpa.onnx.VadModelConfig;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

// On-device live transcription while recording, fully offline: Silero VAD
// cuts the incoming audio into speech segments, multilingual Whisper tiny
// (via sherpa-onnx) transcribes each one, so text lands a phrase at a time,
// in whatever language is being spoken (Whisper auto-detects per segment).
// While someone is still mid-sentence, the in-progress speech is also
// re-decoded every ~1.5s as a "partial" result, so the UI isn't stuck
// waiting for a pause before showing anything.
//
// Everything heavy runs on its own thread: the recorder thread only converts
// + resamples PCM and hands it over, so a slow decode can never stall the
// actual recording (the file is what matters, the transcript is a bonus).
class LiveTranscriber {

    private static final String TAG = "RecoralLiveAsr";
    static final int ASR_RATE = 16000;
    private static final int VAD_WINDOW = 512;
    private static final int PARTIAL_EVERY = (int) (ASR_RATE * 1.5);
    // Whisper's context is 30s, but tiny gets noticeably worse well before
    // that (and on a long clip that switches language mid-way it falls apart
    // entirely, tested), so segments and partials both stay short.
    private static final float MAX_SEGMENT_SECONDS = 12f;
    private static final int MAX_PARTIAL = (int) (ASR_RATE * MAX_SEGMENT_SECONDS);
    private static final int LEAD_IN = ASR_RATE / 2;
    private static final float[] FLUSH = new float[0];

    static class Segment {

        final String text;
        final long startMs;
        final long endMs;
        final String lang;

        Segment(String text, long startMs, long endMs, String lang) {
            this.text = text;
            this.startMs = startMs;
            this.endMs = endMs;
            this.lang = lang;
        }
    }

    interface Listener {
        void onStatus(String status);

        void onSegment(boolean isFinal, Segment segment);
    }

    private final AssetManager assets;
    private final Listener listener;
    // Live: unbounded, the recorder thread must never block on it. File mode
    // (see forFile): bounded, so decoding a long file waits for Whisper to
    // catch up instead of holding the whole file in memory.
    private final LinkedBlockingQueue<float[]> queue;
    private final boolean live;
    private final CountDownLatch done = new CountDownLatch(1);
    private final List<Segment> finals = new ArrayList<>();
    private Thread worker;

    // Resampler state (recorder thread only).
    private double resamplePos = 0;
    private float resamplePrev = 0f;

    // Worker-thread state.
    private Vad vad;
    private OfflineRecognizer recognizer;
    private final float[] vadWindow = new float[VAD_WINDOW];
    private int vadFill = 0;
    private float[] history = new float[ASR_RATE * 30];
    private long historyEnd = 0; // absolute sample index one past the newest sample
    private boolean inSpeech = false;
    private long speechStart = 0;
    private long lastPartialAt = 0;
    private long lastFinalEnd = 0;

    // Live mode only decodes while someone is looking at the transcript
    // (the Transcription tab is open), so recording for voice training
    // doesn't burn the battery on Whisper. Speech is still cut into
    // segments by the cheap VAD meanwhile and kept, so opening the tab
    // catches up from the start. Never opened: nothing is decoded and the
    // recording gets transcribed the normal way after upload.
    private volatile boolean active;
    private volatile boolean everActive;
    private boolean whisperReady = false;
    private final List<Object[]> pending = new ArrayList<>(); // {float[] samples, Long start}

    // Debug builds only: the exact 16kHz audio handed to the VAD/Whisper is
    // also written here, so it can be pulled off the device and compared.
    private java.io.OutputStream debugDump;

    LiveTranscriber(AssetManager assets, Listener listener) {
        this(assets, listener, true);
    }

    private LiveTranscriber(AssetManager assets, Listener listener, boolean live) {
        this.assets = assets;
        this.listener = listener;
        this.live = live;
        this.queue = live ? new LinkedBlockingQueue<>() : new LinkedBlockingQueue<>(16);
        this.active = !live;
        this.everActive = !live;
    }

    void setActive(boolean on) {
        if (on) everActive = true;
        active = on;
    }

    // Transcribing a whole saved file (FileTranscriber): same VAD + Whisper
    // pipeline, but no partial results (nobody watches them) and feeding
    // blocks when the worker is behind.
    static LiveTranscriber forFile(AssetManager assets, Listener listener) {
        return new LiveTranscriber(assets, listener, false);
    }

    void setDebugDump(java.io.File file) {
        try {
            debugDump = new java.io.BufferedOutputStream(new java.io.FileOutputStream(file));
        } catch (java.io.IOException ex) {
            debugDump = null;
        }
    }

    void start() {
        worker = new Thread(this::run, live ? "recoral-live-asr" : "recoral-file-asr");
        if (live) worker.setPriority(Thread.NORM_PRIORITY - 1);
        worker.start();
    }

    // Called from the recorder thread with little-endian 16-bit mono PCM.
    void feedPcm16(byte[] pcm, int length, int srcRate) {
        int n = length / 2;
        if (n == 0) return;
        float[] src = new float[n];
        for (int i = 0; i < n; i++) {
            short s = (short) ((pcm[2 * i] & 0xff) | (pcm[2 * i + 1] << 8));
            src[i] = s / 32768f;
        }
        float[] chunk = srcRate == ASR_RATE ? src : resample(src, srcRate);
        if (live) {
            queue.offer(chunk);
            return;
        }
        putWhileWorkerAlive(chunk);
    }

    // File mode: waits for room in the queue, but gives up once the worker
    // has stopped (cancelled, crashed) so the decoder can never hang on it.
    private void putWhileWorkerAlive(float[] chunk) {
        try {
            while (!queue.offer(chunk, 200, TimeUnit.MILLISECONDS)) {
                if (worker == null || !worker.isAlive()) return;
            }
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        }
    }

    // File mode: stops early, finish() then returns what's done so far.
    void cancel() {
        if (worker != null) worker.interrupt();
    }

    // Linear-interpolation resampler, stateful across chunks so there's no
    // click at every buffer boundary. Index -1 is the previous chunk's last
    // sample. Speech recognition doesn't need anything fancier.
    private float[] resample(float[] src, int srcRate) {
        double step = (double) srcRate / ASR_RATE;
        int n = src.length;
        float[] out = new float[(int) Math.ceil((n - resamplePos) / step) + 1];
        int count = 0;
        double t = resamplePos;
        while (t + 1 < n) {
            int idx = (int) Math.floor(t);
            double frac = t - idx;
            float a = idx < 0 ? resamplePrev : src[idx];
            float b = src[idx + 1];
            out[count++] = (float) (a + (b - a) * frac);
            t += step;
        }
        resamplePos = t - n;
        resamplePrev = src[n - 1];
        if (count == out.length) return out;
        float[] trimmed = new float[count];
        System.arraycopy(out, 0, trimmed, 0, count);
        return trimmed;
    }

    // Flushes whatever speech is still buffered, waits (bounded) for it to be
    // transcribed, frees the models, and returns every final segment.
    List<Segment> finish(long timeoutMs) {
        try {
            if (live) queue.offer(FLUSH);
            else putWhileWorkerAlive(FLUSH);
            if (!done.await(timeoutMs, TimeUnit.MILLISECONDS)) {
                Log.w(TAG, "Timed out waiting for the last segment, returning what's done so far");
                if (worker != null) worker.interrupt();
            }
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
        synchronized (finals) {
            return new ArrayList<>(finals);
        }
    }

    private void run() {
        long t0 = System.currentTimeMillis();
        listener.onStatus("loading");
        boolean ready = loadVad();
        if (ready && active) ready = ensureWhisper();
        Log.i(TAG, "Models " + (ready ? "loaded" : "FAILED to load") + " in " + (System.currentTimeMillis() - t0) + "ms");
        listener.onStatus(ready ? "ready" : "unavailable");
        try {
            while (true) {
                float[] chunk = queue.take();
                if (chunk == FLUSH) {
                    if (ready) flushRemaining();
                    break;
                }
                if (!ready) continue; // keep draining so memory can't grow
                if (active && !whisperReady) {
                    listener.onStatus("loading");
                    ready = ensureWhisper();
                    listener.onStatus(ready ? "ready" : "unavailable");
                    if (!ready) continue;
                }
                process(chunk);
            }
        } catch (InterruptedException ignored) {
            // finish() timed out, just stop
        } catch (Throwable ex) {
            Log.e(TAG, "Live transcription crashed, recording continues without it", ex);
            listener.onStatus("unavailable");
        } finally {
            if (debugDump != null) {
                try {
                    debugDump.close();
                } catch (java.io.IOException ignored) {}
            }
            release();
            done.countDown();
        }
    }

    private boolean ensureWhisper() {
        if (whisperReady) return true;
        try {
            OfflineWhisperModelConfig whisper = new OfflineWhisperModelConfig();
            whisper.setEncoder("asr/whisper-tiny/tiny-encoder.int8.onnx");
            whisper.setDecoder("asr/whisper-tiny/tiny-decoder.int8.onnx");
            whisper.setLanguage(""); // auto-detect, per segment
            whisper.setTask("transcribe");
            OfflineModelConfig model = new OfflineModelConfig();
            model.setWhisper(whisper);
            model.setTokens("asr/whisper-tiny/tiny-tokens.txt");
            model.setModelType("whisper");
            model.setNumThreads(live ? 2 : 4);
            OfflineRecognizerConfig config = new OfflineRecognizerConfig();
            config.setModelConfig(model);
            recognizer = new OfflineRecognizer(assets, config);
            whisperReady = true;
            return true;
        } catch (Throwable ex) {
            Log.e(TAG, "Could not load Whisper", ex);
            return false;
        }
    }

    private boolean loadVad() {
        try {
            SileroVadModelConfig silero = new SileroVadModelConfig();
            silero.setModel("asr/silero_vad.onnx");
            silero.setThreshold(0.5f);
            silero.setMinSilenceDuration(0.5f);
            silero.setMinSpeechDuration(0.25f);
            silero.setWindowSize(VAD_WINDOW);
            // Hard cap per segment so a long unbroken monologue still gets
            // finalized in short pieces, see MAX_SEGMENT_SECONDS.
            silero.setMaxSpeechDuration(MAX_SEGMENT_SECONDS);
            VadModelConfig vadConfig = new VadModelConfig();
            vadConfig.setSileroVadModelConfig(silero);
            vadConfig.setSampleRate(ASR_RATE);
            vadConfig.setNumThreads(1);
            vad = new Vad(assets, vadConfig);
            return true;
        } catch (Throwable ex) {
            Log.e(TAG, "Could not load live transcription models", ex);
            release();
            return false;
        }
    }

    private void process(float[] chunk) {
        if (debugDump != null) {
            byte[] bytes = new byte[chunk.length * 2];
            for (int k = 0; k < chunk.length; k++) {
                int v = Math.max(-32768, Math.min(32767, Math.round(chunk[k] * 32767f)));
                bytes[2 * k] = (byte) v;
                bytes[2 * k + 1] = (byte) (v >> 8);
            }
            try {
                debugDump.write(bytes);
            } catch (java.io.IOException ignored) {}
        }
        appendHistory(chunk);
        int i = 0;
        while (i < chunk.length) {
            int take = Math.min(VAD_WINDOW - vadFill, chunk.length - i);
            System.arraycopy(chunk, i, vadWindow, vadFill, take);
            vadFill += take;
            i += take;
            if (vadFill == VAD_WINDOW) {
                vad.acceptWaveform(vadWindow.clone());
                vadFill = 0;
            }
        }
        drainFinals();

        boolean speaking = vad.isSpeechDetected();
        if (speaking && !inSpeech) {
            inSpeech = true;
            speechStart = Math.max(lastFinalEnd, historyEnd - LEAD_IN);
            lastPartialAt = historyEnd;
        } else if (!speaking && inSpeech && vad.empty()) {
            inSpeech = false;
        }
        // Skip partials when we're falling behind, finals matter more.
        if (live && active && whisperReady && pending.isEmpty() && inSpeech && historyEnd - lastPartialAt >= PARTIAL_EVERY && queue.size() < 4) {
            lastPartialAt = historyEnd;
            long from = Math.max(speechStart, historyEnd - MAX_PARTIAL);
            float[] samples = sliceHistory(from, historyEnd);
            if (samples != null) {
                Segment partial = decode(samples, from, historyEnd);
                if (partial != null) {
                    Log.d(TAG, "partial: " + partial.text);
                    listener.onSegment(false, partial);
                }
            }
        }
    }

    private void flushRemaining() {
        if (vadFill > 0) {
            float[] tail = new float[vadFill];
            System.arraycopy(vadWindow, 0, tail, 0, vadFill);
            vad.acceptWaveform(tail);
            vadFill = 0;
        }
        vad.flush();
        if (!everActive) {
            // Nobody looked at the transcript: don't hold up saving to
            // decode it, the server transcribes the file after upload.
            while (!vad.empty()) vad.pop();
            pending.clear();
            return;
        }
        active = true;
        if (!ensureWhisper()) return;
        drainFinals();
    }

    private void drainFinals() {
        while (!vad.empty()) {
            SpeechSegment seg = vad.front();
            vad.pop();
            pending.add(new Object[] { seg.getSamples(), seg.getStart() });
            lastFinalEnd = seg.getStart() + seg.getSamples().length;
            inSpeech = vad.isSpeechDetected();
            if (inSpeech) {
                speechStart = lastFinalEnd;
                lastPartialAt = historyEnd;
            }
        }
        if (!active || !whisperReady) return;
        // Oldest first, so opening the tab late fills the transcript in
        // order. One per incoming chunk while catching up, so new audio
        // keeps being segmented in between.
        int budget = pending.size() > 1 && queue.size() > 0 ? 1 : pending.size();
        while (budget-- > 0 && !pending.isEmpty()) {
            Object[] p = pending.remove(0);
            float[] samples = (float[]) p[0];
            long start = (Long) p[1];
            long end = start + samples.length;
            Segment result = decode(samples, start, end);
            Log.i(TAG, "final " + start * 1000 / ASR_RATE + "-" + end * 1000 / ASR_RATE + "ms: " + (result == null ? "(none)" : "[" + result.lang + "] " + result.text));
            if (result == null) continue;
            synchronized (finals) {
                finals.add(result);
            }
            listener.onSegment(true, result);
        }
    }

    private Segment decode(float[] samples, long startSample, long endSample) {
        OfflineStream stream = recognizer.createStream();
        try {
            stream.acceptWaveform(samples, ASR_RATE);
            recognizer.decode(stream);
            OfflineRecognizerResult result = recognizer.getResult(stream);
            String text = result.getText() == null ? "" : result.getText().trim();
            if (!hasWords(text)) return null;
            return new Segment(text, startSample * 1000 / ASR_RATE, endSample * 1000 / ASR_RATE, cleanLang(result.getLang()));
        } finally {
            stream.release();
        }
    }

    // Whisper emits bare punctuation or empty strings on noise, never worth showing.
    private static boolean hasWords(String text) {
        for (int i = 0; i < text.length(); i++) {
            if (Character.isLetterOrDigit(text.charAt(i))) return true;
        }
        return false;
    }

    private static String cleanLang(String lang) {
        if (lang == null) return "";
        return lang.replace("<|", "").replace("|>", "").trim();
    }

    private void appendHistory(float[] chunk) {
        int cap = history.length;
        for (float v : chunk) {
            history[(int) (historyEnd % cap)] = v;
            historyEnd++;
        }
    }

    private float[] sliceHistory(long from, long to) {
        int cap = history.length;
        if (to - from <= 0 || historyEnd - from > cap) return null;
        float[] out = new float[(int) (to - from)];
        for (long s = from; s < to; s++) out[(int) (s - from)] = history[(int) (s % cap)];
        return out;
    }

    private void release() {
        if (vad != null) {
            vad.release();
            vad = null;
        }
        if (recognizer != null) {
            recognizer.release();
            recognizer = null;
        }
    }
}
