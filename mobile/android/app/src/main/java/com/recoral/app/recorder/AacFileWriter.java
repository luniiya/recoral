package com.recoral.app.recorder;

import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;

// Encodes raw 16-bit mono PCM into an AAC-LC .m4a, the same output format
// MediaRecorder used to produce. Exists because MediaRecorder never exposes
// the PCM it captures, and live transcription needs exactly that, so the
// recorder now owns an AudioRecord itself and tees each buffer both here and
// to LiveTranscriber.
//
// Presentation timestamps come from the number of samples written, not the
// wall clock, so a pause leaves no gap in the file (same as MediaRecorder's
// pause/resume).
class AacFileWriter {

    private static final long TIMEOUT_US = 10_000;

    private final MediaCodec codec;
    private final MediaMuxer muxer;
    private final MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
    private final int sampleRate;
    private int trackIndex = -1;
    private boolean muxerStarted = false;
    private long samplesQueued = 0;
    private boolean wroteAnySample = false;

    AacFileWriter(File output, int sampleRate, int bitRate) throws IOException {
        this.sampleRate = sampleRate;
        MediaFormat format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, sampleRate, 1);
        format.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
        format.setInteger(MediaFormat.KEY_BIT_RATE, bitRate);
        format.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384);
        codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC);
        codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
        codec.start();
        muxer = new MediaMuxer(output.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
    }

    // pcm is little-endian 16-bit mono, `length` bytes of it are valid.
    void write(byte[] pcm, int length) {
        int offset = 0;
        while (offset < length) {
            int inIndex = codec.dequeueInputBuffer(TIMEOUT_US);
            if (inIndex < 0) {
                drain(false);
                continue;
            }
            ByteBuffer in = codec.getInputBuffer(inIndex);
            in.clear();
            int chunk = Math.min(in.remaining(), length - offset);
            chunk -= chunk % 2; // never split a 16-bit sample
            in.put(pcm, offset, chunk);
            long ptsUs = samplesQueued * 1_000_000L / sampleRate;
            codec.queueInputBuffer(inIndex, 0, chunk, ptsUs, 0);
            samplesQueued += chunk / 2;
            offset += chunk;
            drain(false);
        }
    }

    // Returns false when nothing was ever encoded (recording too short to
    // produce a single AAC frame), the caller treats that file as invalid.
    boolean finish() {
        boolean ok;
        try {
            int inIndex = codec.dequeueInputBuffer(TIMEOUT_US * 50);
            if (inIndex >= 0) {
                long ptsUs = samplesQueued * 1_000_000L / sampleRate;
                codec.queueInputBuffer(inIndex, 0, 0, ptsUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
            }
            drain(true);
        } finally {
            ok = wroteAnySample;
            try {
                codec.stop();
            } catch (RuntimeException ignored) {}
            codec.release();
            try {
                if (muxerStarted) muxer.stop();
            } catch (RuntimeException ex) {
                ok = false;
            }
            muxer.release();
        }
        return ok;
    }

    void abort() {
        try {
            codec.stop();
        } catch (RuntimeException ignored) {}
        codec.release();
        try {
            if (muxerStarted) muxer.stop();
        } catch (RuntimeException ignored) {}
        muxer.release();
    }

    private void drain(boolean untilEos) {
        int idleSpins = 0;
        while (true) {
            int outIndex = codec.dequeueOutputBuffer(info, TIMEOUT_US);
            if (outIndex == MediaCodec.INFO_TRY_AGAIN_LATER) {
                if (!untilEos || ++idleSpins > 200) return;
                continue;
            }
            if (outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                trackIndex = muxer.addTrack(codec.getOutputFormat());
                muxer.start();
                muxerStarted = true;
                continue;
            }
            if (outIndex < 0) continue;
            ByteBuffer out = codec.getOutputBuffer(outIndex);
            boolean isConfig = (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0;
            if (!isConfig && info.size > 0 && muxerStarted) {
                out.position(info.offset);
                out.limit(info.offset + info.size);
                muxer.writeSampleData(trackIndex, out, info);
                wroteAnySample = true;
            }
            codec.releaseOutputBuffer(outIndex, false);
            if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) return;
        }
    }
}
