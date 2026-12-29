/* @refresh reset */
import React from "react";
import {
  state,
  derived,
  reactiveEffect,
  onMount,
  onDestroy,
  tick,
  untrack,
  prop,
  useComponent,
  eventHandler,
  textValue,
} from "$lib/reactivity";
import { getAccentColorHex } from "$lib/accent";
import { AUDIO_FADE_MS, fadeInAndPlay, fadeOutAndPause } from "$lib/audioFade";
import {
  clearMediaSession,
  setMediaSessionHandlers,
  setMediaSessionMetadata,
  setMediaSessionPlaybackState,
  setMediaSessionPositionState,
} from "$lib/mediaSession";
import {
  isSupported as nativePlaybackSupported,
  Playback,
} from "$lib/nativePlayback";
import { isNativePlatform } from "$lib/platform";
import { sharedVolume } from "$lib/sharedVolume";
import { sliderToGain } from "$lib/volume";
import { wavySeekStore } from "$lib/wavySeek";
import GainSlider from "./GainSlider";
import VolumeIcon from "./VolumeIcon";
import "./AudioPlayer.css";
// A repeating sine wave, generated once and reused across instances. Both
// the viewBox and the SVG's actual rendered size are set to the same
// pixel values (no preserveAspectRatio scaling), so a stroke-width here
// maps 1:1 to real pixels instead of getting squished by the track's
// short height, that squish was what made the wave render far thinner
// than the buffered/remaining bars it sits next to.
const WAVE_WIDTH = 1200;
// Taller than the track itself so the wave has real room to swing; its
// container is centered over the thin track rather than clipped to it.
const WAVE_HEIGHT = 24;
const WAVE_LENGTH = 26;
const WAVE_AMPLITUDE = 6;
// Matches the track's original solid-bar thickness (0.35rem = 5.6px).
const WAVE_STROKE_WIDTH = 5.6;
function buildWavePath() {
  const samplesPerWave = 10;
  const step = WAVE_LENGTH / samplesPerWave;
  const midY = WAVE_HEIGHT / 2;
  const points: string[] = [];
  for (let x = 0; x <= WAVE_WIDTH; x += step) {
    const y = midY - WAVE_AMPLITUDE * Math.sin((2 * Math.PI * x) / WAVE_LENGTH);
    points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return `M${points.join(" L")}`;
}
const WAVE_PATH = buildWavePath();
// The element's own duration when it's a real number, else the recording's
// stored length, else 0 (unknown). Never Infinity/NaN, which would break the
// progress maths, show "-0:00", and throw when assigned to currentTime.
export function resolveDuration(media: number, fallback?: number): number {
  if (Number.isFinite(media) && media > 0) return media;
  if (fallback !== undefined && Number.isFinite(fallback) && fallback > 0)
    return fallback;
  return 0;
}
interface Props {
  src: string;
  title: string;
  currentTime?: number;
  playing?: boolean;
  audioEl?: HTMLAudioElement;
  // Bin cards show the recording's fixed total length instead of a
  // counting-down remaining time, more useful at a glance in a list you're
  // not actively scrubbing through.
  showTotalTime?: boolean;
  // Only passed where a favorite even applies (a real, synced recording);
  // on native, this replaces the volume slider spot since phones already
  // have hardware volume, leaving that side otherwise empty felt wasted.
  favorite?: boolean;
  onToggleFavorite?: () => void;
  // Pages showing many simultaneous inline players at once (Bin) hide the
  // per-card slider in favor of one shared floating control instead, see
  // FloatingVolumeControl.tsx; the volume level itself is always the
  // same shared value either way (sharedVolume.ts), this only
  // hides the redundant inline UI.
  hideVolumeControl?: boolean;
  // The recording's known length, used while the element itself reports a
  // non-finite duration: Chrome's MediaRecorder WebM files have no duration
  // in their header, so audio.duration is Infinity until fully read.
  fallbackDuration?: number;
}
export type AudioPlayerHandle = {};
export default function AudioPlayer(
  __incoming: Props & {
    onCurrentTimeChange?: (
      value: Exclude<Props["currentTime"], undefined>,
    ) => void;
    onPlayingChange?: (value: Exclude<Props["playing"], undefined>) => void;
    onAudioElChange?: (value: Props["audioEl"]) => void;
    ref?: React.Ref<AudioPlayerHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let src = prop<Props["src"]>(__props, "src", undefined, false),
      title = prop<Props["title"]>(__props, "title", undefined, false),
      currentTime = prop<Exclude<Props["currentTime"], undefined>>(
        __props,
        "currentTime",
        0,
        true,
      ),
      playing = prop<Exclude<Props["playing"], undefined>>(
        __props,
        "playing",
        false,
        true,
      ),
      audioEl = prop<Props["audioEl"]>(__props, "audioEl", undefined, true),
      showTotalTime = prop<Exclude<Props["showTotalTime"], undefined>>(
        __props,
        "showTotalTime",
        false,
        false,
      ),
      favorite = prop<Props["favorite"]>(__props, "favorite", undefined, false),
      onToggleFavorite = prop<Props["onToggleFavorite"]>(
        __props,
        "onToggleFavorite",
        undefined,
        false,
      ),
      hideVolumeControl = prop<Exclude<Props["hideVolumeControl"], undefined>>(
        __props,
        "hideVolumeControl",
        false,
        false,
      ),
      fallbackDuration = prop<Props["fallbackDuration"]>(
        __props,
        "fallbackDuration",
        undefined,
        false,
      );
    let waveActive = derived(() => playing.value && wavySeekStore.enabled);
    // What the element reports (Infinity/NaN for header-less WebM),
    // and the usable value everything else reads.
    let mediaDuration = state(0);
    let duration = derived(() =>
      resolveDuration(mediaDuration.value, fallbackDuration.value),
    );
    let buffered = state(0);
    let rate = state(1);
    let smoothTime = state(0);
    reactiveEffect(() => {
      src.value;
      currentTime.value = 0;
      smoothTime.value = 0;
      mediaDuration.value = 0;
      buffered.value = 0;
      playing.value = false;
    });
    setMediaSessionHandlers({
      play: () => audioEl.value && fadeInAndPlay(audioEl.value),
      pause: () => audioEl.value && fadeOutAndPause(audioEl.value),
      seekBackward: () => skip(-10),
      seekForward: () => skip(10),
    });
    reactiveEffect(() => {
      setMediaSessionMetadata(title.value);
    });
    reactiveEffect(() => {
      setMediaSessionPlaybackState(playing.value ? "playing" : "paused");
    });
    reactiveEffect(() => {
      setMediaSessionPositionState(
        duration.value,
        rate.value,
        smoothTime.value,
      );
    });
    onDestroy(() => clearMediaSession());
    let nativeSessionStarted = state(false);
    let removeNativeListener: (() => void) | null = null;
    reactiveEffect(() => {
      if (
        !nativePlaybackSupported() ||
        nativeSessionStarted.value ||
        !playing.value
      )
        return;
      nativeSessionStarted.value = true;
      // untrack the position read here: this effect's only real dependency
      // is "has playback started", not the position itself, reading it
      // untracked avoids this effect (and the notification's initial post)
      // being reactive to every rAF-driven smoothTime tick.
      void Playback.start({
        title: title.value,
        playing: true,
        position: untrack(() => audioEl.value?.currentTime ?? smoothTime.value),
        duration: duration.value,
        color: getAccentColorHex(),
      });
    });
    onMount(() => {
      if (!nativePlaybackSupported()) return;
      let active = true;
      void Playback.addListener("playbackAction", (data) => {
        if (data.action === "play")
          audioEl.value && fadeInAndPlay(audioEl.value);
        else if (data.action === "pause")
          audioEl.value && fadeOutAndPause(audioEl.value);
        else if (data.action === "seekBackward") skip(-10);
        else if (data.action === "seekForward") skip(10);
        else if (data.action === "seekTo" && data.position !== undefined)
          seekTo(data.position);
      }).then((handle) => {
        if (active) removeNativeListener = () => handle.remove();
        else void handle.remove();
      });
      return () => {
        active = false;
        removeNativeListener?.();
        removeNativeListener = null;
      };
    });
    reactiveEffect(() => {
      if (!nativePlaybackSupported() || !nativeSessionStarted.value) return;
      void Playback.update({
        title: title.value,
        playing: playing.value,
        position: untrack(() => audioEl.value?.currentTime ?? smoothTime.value),
        duration: duration.value,
        color: getAccentColorHex(),
      });
    });
    reactiveEffect(() => {
      if (
        !nativePlaybackSupported() ||
        !nativeSessionStarted.value ||
        !playing.value
      )
        return;
      const interval = setInterval(() => {
        void Playback.update({
          title: title.value,
          playing: playing.value,
          position: audioEl.value?.currentTime ?? 0,
          duration: duration.value,
          color: getAccentColorHex(),
        });
      }, 1000);
      return () => clearInterval(interval);
    });
    onDestroy(() => {
      removeNativeListener?.();
      if (nativeSessionStarted.value) void Playback.stop();
    });
    reactiveEffect(() => {
      if (!playing.value) {
        // Prefer the live element value over the prop even while paused:
        // `currentTime` only updates on `timeupdate`, so it can lag behind
        // where the rAF loop had already tracked to a moment ago, and
        // falling back to it on pause was itself causing a jump.
        smoothTime.value = audioEl.value
          ? audioEl.value.currentTime
          : currentTime.value;
        return;
      }
      if (!audioEl.value) return;
      const endFadeSec = AUDIO_FADE_MS / 1000;
      let frame = requestAnimationFrame(function tick() {
        smoothTime.value = audioEl.value!.currentTime;
        // Same declick reasoning as fadeOutAndPause/fadeInAndPlay (see
        // audioFade.ts), but for the one stop this component doesn't
        // initiate itself: the browser's own natural end-of-track. Ramping
        // down over the last ~30ms as playback approaches the real end
        // keeps that abrupt hardware-stream stop from producing a click.
        // Only against the element's real duration: the stored fallback is
        // approximate, fading on it could silence the real ending.
        const realDuration = resolveDuration(mediaDuration.value);
        if (realDuration > 0) {
          const remaining = realDuration - smoothTime.value;
          audioEl.value!.volume =
            remaining < endFadeSec
              ? gain.value * Math.max(0, remaining / endFadeSec)
              : gain.value;
        }
        frame = requestAnimationFrame(tick);
      });
      return () => cancelAnimationFrame(frame);
    });
    let playedPct = derived(() =>
      duration.value
        ? Math.min(100, (smoothTime.value / duration.value) * 100)
        : 0,
    );
    let bufferedPct = derived(() =>
      duration.value
        ? Math.min(100, (buffered.value / duration.value) * 100)
        : 0,
    );
    // The inactive segment only spans from the handle to the end (Material 3
    // Expressive's split track), so the buffered stop has to be re-expressed
    // relative to that segment rather than the whole track.
    let bufferedInSegmentPct = derived(() =>
      playedPct.value >= 100
        ? 0
        : Math.max(
            0,
            ((bufferedPct.value - playedPct.value) / (100 - playedPct.value)) *
              100,
          ),
    );
    let seekTrackBackground = derived(
      () => `linear-gradient(to right,
			color-mix(in oklch, var(--accent-500) 38%, transparent) 0%, color-mix(in oklch, var(--accent-500) 38%, transparent) ${bufferedInSegmentPct.value}%,
			color-mix(in oklch, var(--accent-500) 20%, transparent) ${bufferedInSegmentPct.value}%, color-mix(in oklch, var(--accent-500) 20%, transparent) 100%)`,
    );
    function updateBuffered() {
      if (!audioEl.value || audioEl.value.buffered.length === 0) return;
      buffered.value = audioEl.value.buffered.end(
        audioEl.value.buffered.length - 1,
      );
    }
    let gain = derived(() =>
      sharedVolume.muted ? 0 : sliderToGain(sharedVolume.position),
    );
    reactiveEffect(() => {
      if (audioEl.value) audioEl.value.volume = gain.value;
    });
    const RATES = [1, 1.5, 2];
    function formatTime(seconds: number) {
      if (!Number.isFinite(seconds)) return "0:00";
      const m = Math.floor(seconds / 60);
      const s = Math.floor(seconds % 60);
      return `${m}:${s.toString().padStart(2, "0")}`;
    }
    function togglePlay() {
      if (!audioEl.value) return;
      if (playing.value) fadeOutAndPause(audioEl.value);
      else fadeInAndPlay(audioEl.value);
    }
    function skip(delta: number) {
      if (!audioEl.value) return;
      seekTo(audioEl.value.currentTime + delta);
    }
    function cycleRate() {
      const next = RATES[(RATES.indexOf(rate.value) + 1) % RATES.length];
      rate.value = next;
      applyRate();
    }
    // Loading a new src resets the element's playbackRate to
    // defaultPlaybackRate, so set both, and re-apply once metadata loads:
    // otherwise switching recordings silently plays at 1x while the button
    // still shows 1.5x/2x.
    function applyRate() {
      const el = audioEl.value;
      if (!el) return;
      el.defaultPlaybackRate = rate.value;
      if (el.playbackRate !== rate.value) el.playbackRate = rate.value;
    }
    reactiveEffect(() => {
      void src.value;
      void rate.value;
      applyRate();
    });
    let trackEl = state<HTMLDivElement | undefined>();
    let dragging = state(false);
    let volumePopoverOpen = state(false);
    function seekTo(value: number) {
      if (!Number.isFinite(value)) return;
      // Unknown length (0): only clamp at the start rather than pinning
      // every seek to 0.
      const clamped =
        duration.value > 0
          ? Math.max(0, Math.min(duration.value, value))
          : Math.max(0, value);
      if (audioEl.value) {
        try {
          audioEl.value.currentTime = clamped;
        } catch {
          // Not seekable yet (no metadata), nothing to move.
        }
      }
      currentTime.value = clamped;
      // smoothTime otherwise only self-updates while playing (via the rAF
      // loop below); without this, seeking/skipping while paused silently
      // moves the real playback position but leaves the visible playhead
      // and elapsed time frozen on the old spot.
      smoothTime.value = clamped;
      // The native notification's own position push is either the
      // play/pause-transition effect or a while-playing interval, neither
      // of which fires from a seek that happens while paused, so it'd show
      // a stale position until the next play/pause toggle without this.
      if (nativePlaybackSupported() && nativeSessionStarted.value) {
        void Playback.update({
          title: title.value,
          playing: playing.value,
          position: clamped,
          duration: duration.value,
          color: getAccentColorHex(),
        });
      }
    }
    function seekToClientX(clientX: number) {
      if (!trackEl.value || !duration.value) return;
      const rect = trackEl.value.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      seekTo(pct * duration.value);
    }
    function onTrackPointerDown(event: PointerEvent) {
      dragging.value = true;
      trackEl.value?.setPointerCapture(event.pointerId);
      seekToClientX(event.clientX);
    }
    function onTrackPointerMove(event: PointerEvent) {
      if (dragging.value) seekToClientX(event.clientX);
    }
    function onTrackPointerUp() {
      dragging.value = false;
    }
    function onTrackKeydown(event: KeyboardEvent) {
      if (event.key === "ArrowRight" || event.key === "ArrowUp")
        seekTo(currentTime.value + 5);
      else if (event.key === "ArrowLeft" || event.key === "ArrowDown")
        seekTo(currentTime.value - 5);
      else if (event.key === "Home") seekTo(0);
      else if (event.key === "End") seekTo(duration.value);
      else return;
      event.preventDefault();
    }
    function onVolumeInput(event: Event) {
      sharedVolume.setPosition(
        Number((event.currentTarget as HTMLInputElement).value) / 100,
      );
    }
    return {
      render: () => (
        <>
          {" "}
          <audio
            src={src.value}
            preload={"metadata"}
            className={["hidden", "rc-1kl7uug"].filter(Boolean).join(" ")}
            ref={__scope.ref(14413, (__el) => {
              audioEl.value = __el ?? undefined;
            })}
            onPlay={eventHandler(() => (playing.value = true))}
            onPause={eventHandler(() => (playing.value = false))}
            onTimeUpdate={eventHandler(
              () => (currentTime.value = audioEl.value?.currentTime ?? 0),
            )}
            onLoadedMetadata={eventHandler(() => {
              mediaDuration.value = audioEl.value?.duration ?? 0;
              applyRate();
              updateBuffered();
            })}
            onDurationChange={eventHandler(
              () => (mediaDuration.value = audioEl.value?.duration ?? 0),
            )}
            onProgress={eventHandler(updateBuffered)}
          ></audio>{" "}
          <div
            className={["flex flex-col gap-2", "rc-1kl7uug"]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <div
              className={["flex items-center gap-3", "rc-1kl7uug"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <span
                className={[
                  "w-10 shrink-0 text-right text-sm tabular-nums text-gray-400",
                  "rc-1kl7uug",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {formatTime(currentTime.value)}
              </span>{" "}
              <div
                role={"slider"}
                tabIndex={0}
                aria-label={"Seek"}
                aria-valuemin={0}
                aria-valuemax={duration.value || 0}
                aria-valuenow={currentTime.value}
                className={[
                  "seek-track relative h-10 min-w-0 flex-1 cursor-pointer touch-none",
                  "rc-1kl7uug",
                ]
                  .filter(Boolean)
                  .join(" ")}
                ref={__scope.ref(14990, (__el) => {
                  trackEl.value = __el ?? undefined;
                })}
                onPointerDown={eventHandler(onTrackPointerDown)}
                onPointerMove={eventHandler(onTrackPointerMove)}
                onPointerUp={eventHandler(onTrackPointerUp)}
                onKeyDown={eventHandler(onTrackKeydown)}
              >
                {" "}
                {/*  Material 3 Expressive slider: a thick track split into an
                               active and an inactive segment by a small gap on either side of
                               a tall bar handle, outer ends fully rounded, inner ends only
                               slightly, plus a stop-indicator dot at the very end.  */}{" "}
                <div
                  className={[
                    "pointer-events-none absolute top-1/2 right-0 h-4 -translate-y-1/2 rounded-l-[3px] rounded-r-full",
                    "rc-1kl7uug",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={
                    {
                      left: "calc(" + textValue(playedPct.value) + "% + 6px)",
                      background: seekTrackBackground.value,
                    } as React.CSSProperties
                  }
                ></div>{" "}
                <div
                  className={[
                    "pointer-events-none absolute top-1/2 right-1.5 size-1 -translate-y-1/2 rounded-full bg-accent-500",
                    "rc-1kl7uug",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                ></div>{" "}
                <div
                  className={[
                    "pointer-events-none absolute top-1/2 left-0 h-4 -translate-y-1/2 rounded-l-full rounded-r-[3px] bg-accent-500 transition-opacity duration-200",
                    "rc-1kl7uug",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={
                    {
                      width:
                        "max(0px, calc(" +
                        textValue(playedPct.value) +
                        "% - 6px))",
                      opacity: waveActive.value ? 0 : 1,
                    } as React.CSSProperties
                  }
                ></div>{" "}
                <div
                  className={[
                    "pointer-events-none absolute top-1/2 left-0 -translate-y-1/2 overflow-hidden",
                    "rc-1kl7uug",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={
                    {
                      width:
                        "max(0px, calc(" +
                        textValue(playedPct.value) +
                        "% - 6px))",
                      height: textValue(WAVE_HEIGHT) + "px",
                    } as React.CSSProperties
                  }
                >
                  {" "}
                  <svg
                    viewBox={
                      "0 0 " +
                      textValue(WAVE_WIDTH) +
                      " " +
                      textValue(WAVE_HEIGHT)
                    }
                    className={["absolute top-0 left-0", "rc-1kl7uug"]
                      .filter(Boolean)
                      .join(" ")}
                    style={
                      {
                        width: textValue(WAVE_WIDTH) + "px",
                        height: textValue(WAVE_HEIGHT) + "px",
                      } as React.CSSProperties
                    }
                  >
                    {" "}
                    <path
                      d={WAVE_PATH}
                      fill={"none"}
                      stroke={"var(--accent-500)"}
                      strokeWidth={WAVE_STROKE_WIDTH}
                      strokeLinecap={"round"}
                      className={[
                        "wave-path transition-opacity duration-200",
                        waveActive.value ? "wave-active" : "",
                        "rc-1kl7uug",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={
                        {
                          opacity: waveActive.value ? 1 : 0,
                        } as React.CSSProperties
                      }
                    ></path>{" "}
                  </svg>{" "}
                </div>{" "}
                <div
                  className={[
                    "pointer-events-none absolute top-1/2 h-10 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent-500",
                    "rc-1kl7uug",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={
                    {
                      left: textValue(playedPct.value) + "%",
                    } as React.CSSProperties
                  }
                ></div>{" "}
              </div>{" "}
              <span
                className={[
                  "w-10 shrink-0 text-sm tabular-nums text-gray-400",
                  "rc-1kl7uug",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                {showTotalTime.value
                  ? formatTime(duration.value)
                  : duration.value > 0
                    ? `-${formatTime(Math.max(0, duration.value - currentTime.value))}`
                    : formatTime(currentTime.value)}{" "}
              </span>{" "}
            </div>{" "}
            <div
              className={["flex items-center gap-1 md:gap-3", "rc-1kl7uug"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <div
                className={["flex w-16 shrink-0 md:w-28", "rc-1kl7uug"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <button
                  className={[
                    "rounded-full bg-accent-500/10 px-3 py-1.5 text-xs font-semibold text-accent-700 transition hover:bg-accent-500/20 dark:text-accent-400",
                    "rc-1kl7uug",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={eventHandler(cycleRate)}
                >
                  {" "}
                  {rate.value}
                  {"× "}
                </button>{" "}
              </div>{" "}
              <div
                className={[
                  "flex flex-1 items-center justify-center gap-4 md:gap-8",
                  "rc-1kl7uug",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <button
                  aria-label={"Back 10 seconds"}
                  className={[
                    "flex size-11 items-center justify-center rounded-full text-gray-500 transition hover:bg-accent-500/10 dark:text-gray-400",
                    "rc-1kl7uug",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={eventHandler(() => skip(-10))}
                >
                  {" "}
                  <svg
                    viewBox={"0 0 24 24"}
                    fill={"none"}
                    stroke={"currentColor"}
                    strokeWidth={"2.2"}
                    className={["size-6", "rc-1kl7uug"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <path
                      strokeLinecap={"round"}
                      strokeLinejoin={"round"}
                      d={"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5"}
                      className={["rc-1kl7uug"].filter(Boolean).join(" ")}
                    ></path>{" "}
                  </svg>{" "}
                </button>{" "}
                <button
                  aria-label={playing.value ? "Pause" : "Play"}
                  className={[
                    // Material 3 Expressive shape morph: a full stadium while
                    // paused, settling into a rounded square while playing.
                    "flex h-14 w-[4.5rem] items-center justify-center bg-accent-500 text-white transition-[border-radius,background-color] duration-300 hover:bg-accent-600 dark:bg-accent-400 dark:text-gray-950 dark:hover:bg-accent-500 " +
                      (playing.value ? "rounded-2xl" : "rounded-[1.75rem]"),
                    "rc-1kl7uug",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={eventHandler(togglePlay)}
                >
                  {" "}
                  {playing.value ? (
                    <>
                      {" "}
                      <svg
                        viewBox={"0 0 24 24"}
                        fill={"currentColor"}
                        className={["size-6", "rc-1kl7uug"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <rect
                          x={"6"}
                          y={"5"}
                          width={"4"}
                          height={"14"}
                          rx={"1.5"}
                          className={["rc-1kl7uug"].filter(Boolean).join(" ")}
                        ></rect>{" "}
                        <rect
                          x={"14"}
                          y={"5"}
                          width={"4"}
                          height={"14"}
                          rx={"1.5"}
                          className={["rc-1kl7uug"].filter(Boolean).join(" ")}
                        ></rect>{" "}
                      </svg>{" "}
                    </>
                  ) : (
                    <>
                      {" "}
                      <svg
                        viewBox={"0 0 24 24"}
                        fill={"currentColor"}
                        className={["size-6", "rc-1kl7uug"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <path
                          d={"M8 5.5v13l11-6.5-11-6.5Z"}
                          className={["rc-1kl7uug"].filter(Boolean).join(" ")}
                        ></path>{" "}
                      </svg>{" "}
                    </>
                  )}{" "}
                </button>{" "}
                <button
                  aria-label={"Forward 10 seconds"}
                  className={[
                    "flex size-11 items-center justify-center rounded-full text-gray-500 transition hover:bg-accent-500/10 dark:text-gray-400",
                    "rc-1kl7uug",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={eventHandler(() => skip(10))}
                >
                  {" "}
                  <svg
                    viewBox={"0 0 24 24"}
                    fill={"none"}
                    stroke={"currentColor"}
                    strokeWidth={"2.2"}
                    className={["size-6", "rc-1kl7uug"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <path
                      strokeLinecap={"round"}
                      strokeLinejoin={"round"}
                      d={"M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5"}
                      className={["rc-1kl7uug"].filter(Boolean).join(" ")}
                    ></path>{" "}
                  </svg>{" "}
                </button>{" "}
              </div>{" "}
              {/*  Android/iOS manage system volume directly (hardware buttons,
                             the OS volume UI), an in-app slider would just be a second,
                             conflicting volume control, so that side shows the favorite
                             toggle instead on native rather than sitting empty. Pages with many
                             simultaneous inline players (Bin) pass hideVolumeControl instead,
                             relying on FloatingVolumeControl for that page; the reserved width
                             on this wrapper keeps the transport controls centered either way.  */}{" "}
              <div
                className={[
                  "flex w-16 shrink-0 items-center justify-end gap-1.5 md:w-28",
                  "rc-1kl7uug",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                {isNativePlatform() ? (
                  <>
                    {" "}
                    {onToggleFavorite.value ? (
                      <>
                        {" "}
                        <button
                          aria-label={
                            favorite.value ? "Unfavourite" : "Favourite"
                          }
                          className={[
                            "flex size-8 items-center justify-center rounded-full transition hover:bg-gray-100 dark:hover:bg-white/5\n\t\t\t\t\t\t\t" +
                              textValue(
                                favorite.value
                                  ? "text-accent-500"
                                  : "text-gray-400 hover:text-accent-500",
                              ),
                            "rc-1kl7uug",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          onClick={eventHandler(onToggleFavorite.value)}
                        >
                          {" "}
                          <svg
                            viewBox={"0 0 24 24"}
                            fill={favorite.value ? "currentColor" : "none"}
                            stroke={"currentColor"}
                            strokeWidth={"1.8"}
                            className={["size-4", "rc-1kl7uug"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <path
                              strokeLinecap={"round"}
                              strokeLinejoin={"round"}
                              d={
                                "M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z"
                              }
                              className={["rc-1kl7uug"]
                                .filter(Boolean)
                                .join(" ")}
                            ></path>{" "}
                          </svg>{" "}
                        </button>{" "}
                      </>
                    ) : null}{" "}
                  </>
                ) : (
                  <>
                    {!hideVolumeControl.value ? (
                      <>
                        {" "}
                        {/*  An always-inline slider here has no room to shrink once the
                                             detail panel itself gets narrow (list+detail split on a smaller
                                             desktop window), and was overflowing off the edge of the panel
                                             entirely rather than wrapping. A fixed-size button that reveals
                                             the slider in a small popover instead can never overflow, since
                                             the popover is positioned absolutely and doesn't take up row
                                             space. Click-to-toggle (not hover): a hover popover here had a
                                             gap between the button and the popup above it that broke hover
                                             continuity the instant the mouse moved from one to the other,
                                             making the slider disappear before it could ever be dragged.  */}{" "}
                        <div
                          className={["relative", "rc-1kl7uug"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <button
                            aria-label={"Volume"}
                            className={[
                              "flex size-7 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5",
                              "rc-1kl7uug",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            onClick={eventHandler(
                              () =>
                                (volumePopoverOpen.value =
                                  !volumePopoverOpen.value),
                            )}
                          >
                            {" "}
                            <VolumeIcon
                              muted={sharedVolume.muted}
                              gain={gain.value}
                              position={sharedVolume.position}
                            />{" "}
                          </button>{" "}
                          {volumePopoverOpen.value ? (
                            <>
                              {" "}
                              <button
                                aria-label={"Close volume"}
                                className={[
                                  "fixed inset-0 z-10 cursor-default",
                                  "rc-1kl7uug",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                                onClick={eventHandler(
                                  () => (volumePopoverOpen.value = false),
                                )}
                              ></button>{" "}
                              <div
                                className={[
                                  "origin-bottom animate-pop-in absolute right-0 bottom-full z-20 mb-2 flex h-28 w-9 items-center justify-center rounded-full border border-gray-200/70 bg-white/90 p-2 shadow-lg backdrop-blur-lg dark:border-white/10 dark:bg-black/70",
                                  "rc-1kl7uug",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {" "}
                                <GainSlider
                                  value={
                                    sharedVolume.muted
                                      ? 0
                                      : sharedVolume.position * 100
                                  }
                                  oninput={onVolumeInput}
                                  orientation={"vertical"}
                                />{" "}
                              </div>{" "}
                            </>
                          ) : null}{" "}
                        </div>{" "}
                      </>
                    ) : null}
                  </>
                )}{" "}
              </div>{" "}
            </div>{" "}
          </div>{" "}
        </>
      ),
      exposed: {},
    };
  });
}
