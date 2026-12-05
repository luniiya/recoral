// Runs the voice analysis off the UI thread so scrolling and playback stay
// smooth, and streams it back in blocks so a long recording's graph fills
// in progressively instead of after one long wait (matters on phones).
import { createAnalyzer } from "./analyze";

const BLOCK_FRAMES = 2000; // 20 s of audio per message

self.onmessage = (e: MessageEvent<{ id: number; pcm: Float32Array; rate: number }>) => {
  const { id, pcm, rate } = e.data;
  const post = (msg: object, transfer: Transferable[] = []) =>
    (self as unknown as Worker).postMessage({ id, ...msg }, transfer);
  try {
    const an = createAnalyzer(pcm, rate);
    post({ type: "init", frames: an.frames, hop: an.track.hop, loudness: an.track.loudness.slice() });
    for (;;) {
      const { from, to, done } = an.step(BLOCK_FRAMES);
      if (to > from) {
        const parts = [an.track.pitch, an.track.f1, an.track.f2, an.track.f3, an.gender, an.track.weight, an.track.clarity].map((arr) => arr.slice(from, to));
        post({ type: "block", from, to, parts }, parts.map((p) => p.buffer));
      }
      if (done) break;
    }
    post({ type: "done" });
  } catch (err) {
    post({ type: "error", error: String(err) });
  }
};
