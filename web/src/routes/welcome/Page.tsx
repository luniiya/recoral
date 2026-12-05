/* @refresh reset */
import React from "react";
import { useComponent, eventHandler, onMount, state } from "$lib/reactivity";
import { goto } from "$lib/router";
import { auth } from "$lib/auth";
import { voicePreference } from "$lib/voicePreference";

// Shown once, right after creating an account: voice analysis is opt-in,
// but most people would never find it in Settings, so they're asked here
// with a picture of what it is. Either answer can be changed later in
// Settings > Features.
const SHOTS = [
  {
    id: "pitch",
    label: "Pitch",
    alt: "Pitch graph: a voice line over pink, grey and blue bands for female, androgynous and male ranges",
  },
  {
    id: "resonance",
    label: "Resonance",
    alt: "Resonance graph: the F1, F2 and F3 formant lines over time",
  },
];
export default function WelcomePage(__incoming: Record<string, never>) {
  return useComponent(__incoming, () => {
    // Flips between the two pictures by itself until the user picks one.
    let slide = state(0);
    let auto = true;
    onMount(() => {
      if (!auth.user) goto("/login");
      const timer = setInterval(() => {
        if (auto) slide.value = (slide.value + 1) % SHOTS.length;
      }, 3500);
      return () => clearInterval(timer);
    });
    function choose(on: boolean) {
      voicePreference.set(on);
      goto("/");
    }
    return {
      render: () => (
        <>
          <title>{"Welcome to recoral"}</title>
          <section className="relative flex min-h-dvh items-center justify-center bg-white px-4 py-8 dark:bg-black">
            <div className="card relative z-10 w-full max-w-md animate-rise-in p-6 sm:p-8">
              <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                {"Training your voice?"}
                <span className="ml-2 inline-block rounded-full bg-gray-100 px-2 py-0.5 align-middle text-[11px] font-medium text-gray-500 dark:bg-white/10 dark:text-gray-400">
                  {"Beta"}
                </span>
              </h1>
              <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                {
                  "recoral can graph your pitch, resonance, weight and breathiness on your recordings and live while you record, all on your device. It's still early: treat the numbers as a rough guide, not a verdict on your voice."
                }
              </p>
              <div className="relative mt-5 aspect-[800/505] w-full overflow-hidden rounded-xl ring-1 ring-black/5 dark:ring-white/10">
                {SHOTS.map((shot, i) => (
                  <React.Fragment key={shot.id}>
                    <img
                      src={`/onboarding/${shot.id}-light.webp`}
                      alt={shot.alt}
                      className={[
                        "absolute inset-0 size-full transition-opacity duration-500 dark:hidden",
                        i === slide.value ? "opacity-100" : "opacity-0",
                      ].join(" ")}
                    />
                    <img
                      src={`/onboarding/${shot.id}-dark.webp`}
                      alt={shot.alt}
                      className={[
                        "absolute inset-0 hidden size-full transition-opacity duration-500 dark:block",
                        i === slide.value ? "opacity-100" : "opacity-0",
                      ].join(" ")}
                    />
                  </React.Fragment>
                ))}
              </div>
              <div className="mt-3 flex justify-center gap-1.5">
                {SHOTS.map((shot, i) => (
                  <button
                    key={shot.id}
                    type="button"
                    className={[
                      "rounded-full px-3 py-1 text-xs font-medium transition",
                      i === slide.value
                        ? "bg-accent-500 text-white"
                        : "bg-gray-100 text-gray-500 hover:text-gray-700 dark:bg-white/10 dark:text-gray-400 dark:hover:text-gray-200",
                    ].join(" ")}
                    onClick={eventHandler(() => {
                      auto = false;
                      slide.value = i;
                    })}
                  >
                    {shot.label}
                  </button>
                ))}
              </div>
              <div className="mt-6 flex flex-col gap-2">
                <button
                  type="button"
                  className="rounded-full bg-accent-500 py-2.5 text-sm font-semibold text-white transition hover:bg-accent-600"
                  onClick={eventHandler(() => choose(true))}
                >
                  {"Turn on voice analysis"}
                </button>
                <button
                  type="button"
                  className="rounded-full py-2.5 text-sm font-semibold text-gray-600 ring-1 ring-gray-200 transition hover:bg-gray-50 dark:text-gray-300 dark:ring-white/10 dark:hover:bg-white/5"
                  onClick={eventHandler(() => choose(false))}
                >
                  {"Not now"}
                </button>
              </div>
              <p className="mt-4 text-center text-xs text-gray-400">
                {"You can change this anytime in Settings › Features."}
              </p>
            </div>
          </section>
        </>
      ),
      exposed: {},
    };
  });
}
