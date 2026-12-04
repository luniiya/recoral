package com.recoral.app.recorder;

import android.media.MediaCodec;
import android.media.MediaFormat;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;

// Encodes raw 16-bit mono PCM into a lossless .flac file with Android's
// built-in FLAC encoder (MediaCodec). Recordings used to be AAC-LC .m4a;
// recoral stores FLAC by default since 2026-12-04, so the phone records
// lossless directly instead of handing the server an already-lossy file.
//
// A FLAC file is just the "fLaC" marker, metadata blocks (STREAMINFO at
// least), then frames. The encoder's first output buffer (flagged
// CODEC_CONFIG) carries the metadata, every later one is a frame, so they're
// written out back to back; no muxer involved (MediaMuxer can't write FLAC).
//
// The encoder writes STREAMINFO before it knows the length, so finish()
// patches the total sample count in afterwards, which players use for the
// duration and seeking.
class FlacFileWriter {

    private static final long TIMEOUT_US = 10_000;
    private static final byte[] MARKER = { 'f', 'L', 'a', 'C' };

    private final File output;
    private final MediaCodec codec;
    private final OutputStream out;
    private final MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
    private final int sampleRate;
    private long samplesQueued = 0;
    private boolean wroteHeader = false;
    private boolean wroteAnyFrame = false;
    // Where STREAMINFO's body starts in the file, -1 if it wasn't seen.
    private long streamInfoOffset = -1;
    private long bytesWritten = 0;

    FlacFileWriter(File output, int sampleRate) throws IOException {
        this.output = output;
        this.sampleRate = sampleRate;
        MediaFormat format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_FLAC, sampleRate, 1);
        format.setInteger(MediaFormat.KEY_FLAC_COMPRESSION_LEVEL, 5);
        format.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384);
        codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_FLAC);
        codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
        codec.start();
        out = new BufferedOutputStream(new FileOutputStream(output));
    }

    // pcm is little-endian 16-bit mono, `length` bytes of it are valid.
    void write(byte[] pcm, int length) throws IOException {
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
    // produce a single frame), the caller treats that file as invalid.
    boolean finish() {
        boolean ok;
        try {
            int inIndex = codec.dequeueInputBuffer(TIMEOUT_US * 50);
            if (inIndex >= 0) {
                long ptsUs = samplesQueued * 1_000_000L / sampleRate;
                codec.queueInputBuffer(inIndex, 0, 0, ptsUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
            }
            drain(true);
        } catch (IOException ex) {
            wroteAnyFrame = false;
        } finally {
            ok = wroteAnyFrame;
            try {
                codec.stop();
            } catch (RuntimeException ignored) {}
            codec.release();
            try {
                out.close();
            } catch (IOException ex) {
                ok = false;
            }
        }
        if (ok) patchTotalSamples();
        return ok;
    }

    void abort() {
        try {
            codec.stop();
        } catch (RuntimeException ignored) {}
        codec.release();
        try {
            out.close();
        } catch (IOException ignored) {}
    }

    private void drain(boolean untilEos) throws IOException {
        int idleSpins = 0;
        while (true) {
            int outIndex = codec.dequeueOutputBuffer(info, TIMEOUT_US);
            if (outIndex == MediaCodec.INFO_TRY_AGAIN_LATER) {
                if (!untilEos || ++idleSpins > 200) return;
                continue;
            }
            if (outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                // Some encoder versions only hand the header over here, as
                // csd-0, instead of as a CODEC_CONFIG buffer.
                ByteBuffer csd = codec.getOutputFormat().getByteBuffer("csd-0");
                if (csd != null && !wroteHeader) writeHeader(csd);
                continue;
            }
            if (outIndex < 0) continue;
            ByteBuffer buf = codec.getOutputBuffer(outIndex);
            buf.position(info.offset);
            buf.limit(info.offset + info.size);
            boolean isConfig = (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0;
            if (isConfig) {
                if (!wroteHeader && info.size > 0) writeHeader(buf);
            } else if (info.size > 0) {
                if (!wroteHeader) throw new IOException("FLAC encoder produced audio before its header");
                writeBytes(buf);
                wroteAnyFrame = true;
            }
            codec.releaseOutputBuffer(outIndex, false);
            if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) return;
        }
    }

    private void writeHeader(ByteBuffer header) throws IOException {
        byte[] bytes = new byte[header.remaining()];
        header.duplicate().get(bytes);
        boolean hasMarker = bytes.length >= 4 && bytes[0] == 'f' && bytes[1] == 'L' && bytes[2] == 'a' && bytes[3] == 'C';
        if (!hasMarker) {
            out.write(MARKER);
            bytesWritten += 4;
        }
        // STREAMINFO is always the first metadata block: 4-byte block
        // header, then its 34-byte body.
        streamInfoOffset = bytesWritten + (hasMarker ? 4 : 0) + 4;
        out.write(bytes);
        bytesWritten += bytes.length;
        wroteHeader = true;
    }

    private void writeBytes(ByteBuffer buf) throws IOException {
        byte[] bytes = new byte[buf.remaining()];
        buf.get(bytes);
        out.write(bytes);
        bytesWritten += bytes.length;
    }

    // STREAMINFO body layout: min/max block size (2+2 bytes), min/max frame
    // size (3+3), then one 64-bit field holding sample rate (20 bits),
    // channels-1 (3), bits per sample-1 (5) and total samples (36).
    private void patchTotalSamples() {
        if (streamInfoOffset < 0) return;
        try (RandomAccessFile file = new RandomAccessFile(output, "rw")) {
            long pos = streamInfoOffset + 10;
            file.seek(pos);
            long packed = file.readLong();
            long mask = (1L << 36) - 1;
            packed = (packed & ~mask) | (samplesQueued & mask);
            file.seek(pos);
            file.writeLong(packed);
        } catch (IOException ignored) {
            // A FLAC with an unknown length still plays, just without a
            // duration up front.
        }
    }
}
