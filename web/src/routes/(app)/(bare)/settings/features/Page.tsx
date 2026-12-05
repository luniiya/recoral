/* @refresh reset */
// Opt-in tools that aren't about how the app looks: Voice analysis now,
// more later (speakers, clean up, music...).
import React from "react";
import { state, useComponent, eventHandler } from "$lib/reactivity";
import Toggle from "$lib/components/Toggle";
import { voicePreference } from "$lib/voicePreference";
import {
  pitchRanges,
  DEFAULT_PITCH_BOUNDARIES,
  PITCH_BOUNDARY_LABELS,
} from "$lib/voice/pitchRanges";

const BLUE = "rgb(90,170,230)";
const GREY = "rgb(150,150,160)";
const PINK = "rgb(255,120,150)";
// Highest first, like the graph. The swatch shows what's on either side.
const BOUNDARY_ROWS: { index: number; below: string; above: string }[] = [
  { index: 3, below: PINK, above: "transparent" },
  { index: 2, below: GREY, above: PINK },
  { index: 1, below: BLUE, above: GREY },
  { index: 0, below: "transparent", above: BLUE },
];

export type FeaturesPageHandle = {};
export default function FeaturesPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<FeaturesPageHandle>;
  },
) {
  return useComponent(__incoming, () => {
    // Bumped on reset so the uncontrolled inputs remount with the defaults.
    let resetKey = state(0);
    const input =
      "w-16 rounded-lg bg-black/5 px-2 py-1.5 text-center text-sm text-gray-900 outline-none focus:ring-2 focus:ring-accent-500/40 dark:bg-white/10 dark:text-gray-100";
    return {
      render: () => (
        <>
          <title>{"recoral - Features"}</title>
          <h1 className="mb-6 text-lg font-semibold text-gray-900 dark:text-gray-100">
            {"Features"}
          </h1>
          <div className="card mb-6 p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm text-gray-900 dark:text-gray-100">{"Voice analysis"}</p>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {
                    "Adds a Voice tab to recordings with pitch, resonance and gender graphs, for voice training. Computed on this device, nothing is uploaded."
                  }
                </p>
              </div>
              <Toggle
                checked={voicePreference.enabled}
                onchange={(checked) => voicePreference.set(checked)}
              />
            </div>
            {voicePreference.enabled ? (
              <div className="mt-5 border-t border-gray-100 pt-5 dark:border-white/10">
                <div className="mb-1 flex items-center justify-between gap-4">
                  <p className="text-sm text-gray-900 dark:text-gray-100">{"Pitch ranges"}</p>
                  <button
                    type="button"
                    className="rounded-full px-3 py-1 text-xs font-medium text-accent-600 transition hover:bg-accent-50 dark:text-accent-400 dark:hover:bg-accent-500/10"
                    onClick={eventHandler(() => {
                      pitchRanges.reset();
                      resetKey.value++;
                    })}
                  >
                    {"Reset"}
                  </button>
                </div>
                <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
                  {"Where the coloured bands behind the pitch graph meet, in Hz."}
                </p>
                <div key={resetKey.value} className="flex flex-col gap-3">
                  {BOUNDARY_ROWS.map((row) => {
                    const hz = pitchRanges.boundaries[row.index];
                    const def = DEFAULT_PITCH_BOUNDARIES[row.index];
                    return (
                      <div key={row.index} className="flex items-center gap-3">
                        <span
                          className="size-3 shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/15"
                          style={{
                            background: `linear-gradient(to top, ${row.below} 50%, ${row.above} 50%)`,
                          }}
                        />
                        <span className="flex-1 text-sm text-gray-700 dark:text-gray-200">
                          {PITCH_BOUNDARY_LABELS[row.index]}
                        </span>
                        {hz !== def ? (
                          <button
                            type="button"
                            aria-label={`Reset to ${def} Hz`}
                            title={`Reset to ${def} Hz`}
                            className="flex size-7 items-center justify-center rounded-full text-gray-400 transition hover:bg-black/5 hover:text-accent-600 dark:hover:bg-white/10"
                            onClick={eventHandler(() => {
                              pitchRanges.setBoundary(row.index, def);
                              resetKey.value++;
                            })}
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-3.5">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" />
                            </svg>
                          </button>
                        ) : null}
                        <input
                          type="number"
                          inputMode="numeric"
                          aria-label={`${PITCH_BOUNDARY_LABELS[row.index]} (Hz)`}
                          className={input}
                          defaultValue={hz}
                          onChange={eventHandler((e: React.ChangeEvent<HTMLInputElement>) => {
                            pitchRanges.setBoundary(row.index, Number(e.currentTarget.value));
                          })}
                          // A value that would cross a neighbour isn't applied;
                          // snap the box back to what's actually in use.
                          onBlur={eventHandler(() => resetKey.value++)}
                        />
                        <span className="w-5 text-sm text-gray-400">{"Hz"}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
