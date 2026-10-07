/* @refresh reset */
import React from "react";
import {
  derived,
  prop,
  useComponent,
  eventHandler,
  Transition,
  Presence,
  textValue,
} from "$lib/reactivity";
import { isNativePlatform } from "$lib/platform";
import { scrubbingStore } from "$lib/scrubbing";
import { selectionStore } from "$lib/selection";
import { sharedVolume } from "$lib/sharedVolume";
import { sliderToGain } from "$lib/volume";
import GainSlider from "./GainSlider";
import VolumeIcon from "./VolumeIcon";
interface Props {
  // Recordings/Favourites/Archive also show a mobile floating search bar
  // + record FAB at this same bottom offset (Bin doesn't), so this needs
  // extra clearance there to avoid sitting on top of it.
  raised?: boolean;
}
export type FloatingVolumeControlHandle = {};
export default function FloatingVolumeControl(
  __incoming: Props & {
    ref?: React.Ref<FloatingVolumeControlHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let raised = prop<Exclude<Props["raised"], undefined>>(
      __props,
      "raised",
      false,
      false,
    );
    let gain = derived(() =>
      sharedVolume.muted ? 0 : sliderToGain(sharedVolume.position),
    );
    function onInput(event: Event) {
      sharedVolume.setPosition(
        Number((event.currentTarget as HTMLInputElement).value) / 100,
      );
    }
    return {
      render: () => (
        <>
          {" "}
          <Presence
            present={Boolean(
              !scrubbingStore.active &&
              !isNativePlatform() &&
              !selectionStore.active,
            )}
            render={() => (
              <>
                {" "}
                {/*  One shared volume control for pages that show many simultaneous inline
                             AudioPlayers at once (Bin), instead of a separate slider per card, see
                             sharedVolume.ts. Fixed bottom-right, thumb-reachable, out of the
                             way of the cards themselves. Hidden while the Scrubber (same corner) is
                             in use, see scrubbing.ts. Hidden entirely on native (mobile
                             owns volume via hardware buttons already, same reasoning as
                             AudioPlayer's own in-panel slider). Also hidden during multi-select,
                             desktop included: it sits in the same bottom-right corner selecting
                             cards is happening in/near, floating on top and getting in the way,
                             unlike the scrubber/native cases this one isn't about a conflicting
                             control, just physical overlap with what you're doing.  */}{" "}
                <Transition
                  kind="scale"
                  options={{ duration: 200, start: 0.85 }}
                >
                  <div
                    className={[
                      "fixed right-4 z-30 flex flex-col items-center gap-2 rounded-full border border-gray-200/70 bg-white/90 p-2.5 shadow-lg backdrop-blur-lg md:right-6 md:bottom-6 dark:border-white/10 dark:bg-black/70\n\t\t\t" +
                        textValue(
                          raised.value
                            ? "bottom-[calc(9rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom)))]"
                            : "bottom-[calc(5rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom)))]",
                        ),
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <button
                      aria-label={
                        sharedVolume.muted || gain.value === 0
                          ? "Unmute"
                          : "Mute"
                      }
                      className={[
                        "flex size-7 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/10",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(sharedVolume.toggleMute)}
                    >
                      {" "}
                      <VolumeIcon
                        muted={sharedVolume.muted}
                        gain={gain.value}
                        position={sharedVolume.position}
                        class={"size-4"}
                      />{" "}
                    </button>{" "}
                    <div
                      className={[
                        "flex h-28 w-6 items-center justify-center py-1",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <GainSlider
                        value={
                          sharedVolume.muted ? 0 : sharedVolume.position * 100
                        }
                        oninput={onInput}
                        orientation={"vertical"}
                      />{" "}
                    </div>{" "}
                  </div>
                </Transition>{" "}
              </>
            )}
          />
        </>
      ),
      exposed: {},
    };
  });
}
