package com.recoral.app.recorder;

import android.content.res.AssetManager;
import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

// Transcribes a saved recording on the phone ("Retranscribe > On this
// phone"), with the same on-device Whisper + VAD pipeline as live
// transcription (LiveTranscriber in file mode). Decodes whatever Android can
// read (FLAC, the older AAC .m4a recordings, MP3 imports...) to PCM, downmixes
// to mono and feeds it in; the transcriber's bounded queue paces decoding
// to Whisper's speed so a long file never sits in memory whole.
class FileTranscriber {

    interface Progress {
        // 0..1, by audio position.
        void onProgress(double fraction);
    }

    private static final long TIMEOUT_US = 10_000;

    static List<LiveTranscriber.Segment> transcribe(AssetManager assets, File file, Progress progress, AtomicBoolean cancelled)
        throws IOException {
        final String[] status = { "loading" };
        LiveTranscriber transcriber = LiveTranscriber.forFile(
            assets,
            new LiveTranscriber.Listener() {
                @Override
                public void onStatus(String s) {
                    status[0] = s;
                }

                @Override
                public void onSegment(boolean isFinal, LiveTranscriber.Segment segment) {}
            }
        );

        MediaExtractor extractor = new MediaExtractor();
        MediaCodec decoder = null;
        transcriber.start();
        try {
            extractor.setDataSource(file.getAbsolutePath());
            int track = -1;
            MediaFormat format = null;
            for (int i = 0; i < extractor.getTrackCount(); i++) {
                MediaFormat f = extractor.getTrackFormat(i);
                String mime = f.getString(MediaFormat.KEY_MIME);
                if (mime != null && mime.startsWith("audio/")) {
                    track = i;
                    format = f;
                    break;
                }
            }
            if (track < 0) throw new IOException("No audio in this file.");
            extractor.selectTrack(track);
            long durationUs = format.containsKey(MediaFormat.KEY_DURATION) ? format.getLong(MediaFormat.KEY_DURATION) : 0;

            decoder = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME));
            decoder.configure(format, null, null, 0);
            decoder.start();

            int sampleRate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE);
            int channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
            int pcmEncoding = AudioFormat.ENCODING_PCM_16BIT;
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            boolean inputDone = false;
            boolean outputDone = false;
            byte[] mono = new byte[0];

            while (!outputDone) {
                if (cancelled.get()) {
                    transcriber.cancel();
                    throw new IOException("Cancelled");
                }
                if ("unavailable".equals(status[0])) {
                    throw new IOException("On-device transcription isn't available on this device.");
                }
                if (!inputDone) {
                    int in = decoder.dequeueInputBuffer(TIMEOUT_US);
                    if (in >= 0) {
                        ByteBuffer buf = decoder.getInputBuffer(in);
                        int size = extractor.readSampleData(buf, 0);
                        if (size < 0) {
                            decoder.queueInputBuffer(in, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                            inputDone = true;
                        } else {
                            decoder.queueInputBuffer(in, 0, size, extractor.getSampleTime(), 0);
                            extractor.advance();
                        }
                    }
                }
                int out = decoder.dequeueOutputBuffer(info, TIMEOUT_US);
                if (out == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    MediaFormat of = decoder.getOutputFormat();
                    sampleRate = of.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                    channels = of.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                    if (of.containsKey(MediaFormat.KEY_PCM_ENCODING)) pcmEncoding = of.getInteger(MediaFormat.KEY_PCM_ENCODING);
                    continue;
                }
                if (out < 0) continue;
                ByteBuffer buf = decoder.getOutputBuffer(out);
                if (info.size > 0 && buf != null) {
                    buf.position(info.offset);
                    buf.limit(info.offset + info.size);
                    mono = toMono16(buf.slice().order(ByteOrder.LITTLE_ENDIAN), channels, pcmEncoding, mono);
                    int frames = info.size / (channels * bytesPerSample(pcmEncoding));
                    transcriber.feedPcm16(mono, frames * 2, sampleRate);
                    if (durationUs > 0) progress.onProgress(Math.min(1.0, (double) info.presentationTimeUs / durationUs));
                }
                decoder.releaseOutputBuffer(out, false);
                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outputDone = true;
            }
            // Whatever is still queued is at most a few seconds of audio.
            List<LiveTranscriber.Segment> segments = transcriber.finish(120_000);
            progress.onProgress(1.0);
            return segments;
        } catch (IOException ex) {
            transcriber.cancel();
            transcriber.finish(5_000);
            throw ex;
        } catch (RuntimeException ex) {
            transcriber.cancel();
            transcriber.finish(5_000);
            throw new IOException("Couldn't read this recording's audio.", ex);
        } finally {
            if (decoder != null) {
                try {
                    decoder.stop();
                } catch (RuntimeException ignored) {}
                decoder.release();
            }
            extractor.release();
        }
    }

    private static int bytesPerSample(int pcmEncoding) {
        if (pcmEncoding == AudioFormat.ENCODING_PCM_FLOAT || pcmEncoding == AudioFormat.ENCODING_PCM_32BIT) return 4;
        if (pcmEncoding == AudioFormat.ENCODING_PCM_24BIT_PACKED) return 3;
        if (pcmEncoding == AudioFormat.ENCODING_PCM_8BIT) return 1;
        return 2;
    }

    // Decoder output (interleaved, any of the PCM encodings Android uses) to
    // 16-bit little-endian mono, averaging the channels.
    private static byte[] toMono16(ByteBuffer src, int channels, int pcmEncoding, byte[] reuse) {
        int bps = bytesPerSample(pcmEncoding);
        int frames = src.remaining() / (channels * bps);
        byte[] out = reuse.length >= frames * 2 ? reuse : new byte[frames * 2];
        for (int f = 0; f < frames; f++) {
            float sum = 0;
            for (int c = 0; c < channels; c++) sum += readSample(src, pcmEncoding);
            int v = Math.max(-32768, Math.min(32767, Math.round(sum / channels * 32767f)));
            out[2 * f] = (byte) v;
            out[2 * f + 1] = (byte) (v >> 8);
        }
        return out;
    }

    private static float readSample(ByteBuffer src, int pcmEncoding) {
        switch (pcmEncoding) {
            case AudioFormat.ENCODING_PCM_FLOAT:
                return src.getFloat();
            case AudioFormat.ENCODING_PCM_32BIT:
                return src.getInt() / 2147483648f;
            case AudioFormat.ENCODING_PCM_24BIT_PACKED: {
                int b0 = src.get() & 0xff, b1 = src.get() & 0xff, b2 = src.get();
                return ((b2 << 16) | (b1 << 8) | b0) / 8388608f;
            }
            case AudioFormat.ENCODING_PCM_8BIT:
                return ((src.get() & 0xff) - 128) / 128f;
            default:
                return src.getShort() / 32768f;
        }
    }
}
