/* @refresh reset */
import { useComponent, reactiveEffect } from "$lib/reactivity";
import { liveRecordingStore } from "$lib/liveRecording";

// Text appearing while recording, from the on-device live transcriber
// (native only, see LiveTranscriber.java). Settled phrases render as normal
// text, the in-progress guess for speech that's still going renders muted
// after them, and the view keeps itself scrolled to the newest words, like
// Google Recorder's own live transcript.
export default function LiveTranscript() {
  return useComponent({}, () => {
    let scroller: HTMLDivElement | null = null;
    reactiveEffect(() => {
      // Read both so this re-runs whenever either changes.
      void liveRecordingStore.liveSegments;
      void liveRecordingStore.livePartial;
      queueMicrotask(() => {
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      });
    });
    function emptyLabel() {
      switch (liveRecordingStore.liveStatus) {
        case "loading":
          return "Preparing live transcription…";
        case "unavailable":
          return "Live transcription isn't available on this device";
        default:
          return "Listening…";
      }
    }
    return {
      render: () => {
        const segments = liveRecordingStore.liveSegments;
        const partial = liveRecordingStore.livePartial;
        const empty = segments.length === 0 && !partial;
        return (
          <div
            ref={(node) => {
              scroller = node;
            }}
            aria-live="polite"
            aria-label="Live transcript"
            className="min-h-0 w-full flex-1 overflow-y-auto px-5 pb-3"
          >
            {empty ? (
              <p className="pt-10 text-center text-sm text-gray-500 dark:text-gray-400">
                {emptyLabel()}
              </p>
            ) : (
              <p className="text-base leading-relaxed text-gray-900 dark:text-gray-100">
                {segments.map((segment, index) => (
                  <span key={`${segment.startMs}-${index}`}>
                    {index > 0 ? " " : ""}
                    {segment.text}
                  </span>
                ))}
                {partial ? (
                  <span className="text-gray-400 dark:text-gray-500">
                    {segments.length > 0 ? " " : ""}
                    {partial}
                  </span>
                ) : null}
              </p>
            )}
          </div>
        );
      },
      exposed: {},
    };
  });
}
