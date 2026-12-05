/* @refresh reset */
import React from "react";
import {
  prop,
  useComponent,
  eventHandler,
  Portal,
  type Snippet,
  textValue,
} from "$lib/reactivity";
import { useEscapeToClose } from "$lib/vimEscapeToClose";
interface Props {
  onclose: () => void;
  children: Snippet;
  // Confirm/prompt popups (the common case) want the narrow default;
  // content-heavier panels (e.g. FilterPanel's date range + tags) can
  // widen it instead of the whole app reaching for a bespoke overlay.
  maxWidth?: string;
  // Opt-in: always centered (same position on every screen size, not just
  // desktop) with a dimming scrim behind it, for content substantial
  // enough to want that treatment, e.g. FilterPanel. Default keeps the
  // original lightweight bottom-anchored-on-mobile/centered-on-desktop
  // dialog with no scrim, used by quick confirm/prompt popups.
  centered?: boolean;
}
export type DialogHandle = {};
export default function Dialog(
  __incoming: Props & {
    ref?: React.Ref<DialogHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let onclose = prop<Props["onclose"]>(__props, "onclose", undefined, false),
      children = prop<Props["children"]>(__props, "children", undefined, false),
      maxWidth = prop<Exclude<Props["maxWidth"], undefined>>(
        __props,
        "maxWidth",
        "max-w-xs",
        false,
      ),
      centered = prop<Exclude<Props["centered"], undefined>>(
        __props,
        "centered",
        false,
        false,
      );
    useEscapeToClose(() => onclose.value());
    function portal(node: HTMLElement) {
      document.body.appendChild(node);
      return {
        destroy() {
          node.remove();
        },
      };
    }
    return {
      render: () => (
        <>
          {" "}
          {/*  Generic frosted-glass dialog shell. Default: no dark scrim (would fight
                     the flat, no-decoration design language for something this lightweight),
                     bottom-anchored on mobile so it's always in one-handed thumb reach
                     regardless of where on screen the thing that opened it was, centered on
                     desktop where that isn't a concern. `centered` opts into a proper
                     centered-window treatment instead (same position everywhere, dimmed
                     backdrop) for panels substantial enough to want that. Anything that
                     needs a confirm/prompt popup should use this instead of building its own
                     overlay, see TagRemoveConfirm.tsx for an example.  */}{" "}
          <Portal>
            <div
              className={[
                "fixed z-50 flex justify-center px-4 " +
                  textValue(
                    centered.value
                      ? "inset-0 items-center"
                      : "inset-x-0 bottom-0 pb-[calc(1.5rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom)))] md:inset-0 md:items-center md:pb-4",
                  ),
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <button
                aria-label={"Close"}
                className={[
                  "fixed inset-0 cursor-default " +
                    textValue(centered.value ? "animate-fade-in bg-black/20" : ""),
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={eventHandler(onclose.value)}
              ></button>{" "}
              <div
                className={[
                  "relative z-10 max-h-[85vh] w-full " +
                    textValue(centered.value ? "animate-pop-in " : "animate-sheet-in md:animate-pop-in ") +
                    textValue(maxWidth.value) +
                    " overflow-y-auto rounded-2xl border border-gray-200/70 bg-white/70 p-5 text-center shadow-lg backdrop-blur-lg dark:border-white/10 dark:bg-black/60",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                {children.value()}{" "}
              </div>{" "}
            </div>
          </Portal>
        </>
      ),
      exposed: {},
    };
  });
}
