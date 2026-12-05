/* @refresh reset */
import React from "react";
import { segmentedIndicator } from "$lib/motion";
import { prop, useComponent, eventHandler, textValue } from "$lib/reactivity";
interface Tab {
  value: string;
  label: string;
}
interface Props {
  tabs: Tab[];
  active: string;
  onselect: (value: string) => void;
}
export type TabsHandle = {};
export default function Tabs(
  __incoming: Props & {
    ref?: React.Ref<TabsHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let tabs = prop<Props["tabs"]>(__props, "tabs", undefined, false),
      active = prop<Props["active"]>(__props, "active", undefined, false),
      onselect = prop<Props["onselect"]>(__props, "onselect", undefined, false);
    const indicator = segmentedIndicator();
    return {
      render: () => (
        <>
          {" "}
          {/*  Generic pill-tab bar, lifted out of what used to be hand-duplicated markup
                     (RecordingDetail's Audio/Transcription toggle, this project's own theme
                     picker). Pure controlled component: active state and click handling are
                     both owned by the caller, so it works equally for a local state toggle
                     or for navigation-backed tabs (onselect calling goto()).  */}{" "}
          <div
            ref={indicator}
            className={[
              "relative inline-flex rounded-full bg-black/5 p-1 dark:bg-white/10",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <span className="tab-indicator pointer-events-none absolute top-1 bottom-1 left-0 rounded-full bg-accent-500 shadow-sm" />
            {" "}
            {tabs.value.map((tab, __index) => (
              <React.Fragment key={tab.value}>
                {
                  <>
                    {" "}
                    <button
                      type={"button"}
                      data-active={active.value === tab.value || undefined}
                      className={[
                        "relative z-10 rounded-full px-4 py-1.5 text-sm font-medium transition\n\t\t\t\t" +
                          textValue(
                            active.value === tab.value
                              ? "text-white"
                              : "text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white",
                          ),
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(() => onselect.value(tab.value))}
                    >
                      {" "}
                      {tab.label}{" "}
                    </button>{" "}
                  </>
                }
              </React.Fragment>
            ))}{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
