/* @refresh reset */
import React from "react";
import { prop, useComponent, eventHandler } from "$lib/reactivity";
import Dialog from "./Dialog";
interface Props {
  label: string;
  onconfirm: () => void;
  oncancel: () => void;
}
export type TagRemoveConfirmHandle = {};
export default function TagRemoveConfirm(
  __incoming: Props & {
    ref?: React.Ref<TagRemoveConfirmHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let label = prop<Props["label"]>(__props, "label", undefined, false),
      onconfirm = prop<Props["onconfirm"]>(
        __props,
        "onconfirm",
        undefined,
        false,
      ),
      oncancel = prop<Props["oncancel"]>(__props, "oncancel", undefined, false);
    return {
      render: () => (
        <>
          {" "}
          <Dialog
            onclose={oncancel.value}
            children={() => (
              <>
                {" "}
                <p
                  className={["mb-4 text-sm text-gray-900 dark:text-gray-100"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" Remove "}
                  <span className={["font-semibold"].filter(Boolean).join(" ")}>
                    {label.value}
                  </span>
                  {" from this recording? "}
                </p>{" "}
                <div className={["flex gap-2"].filter(Boolean).join(" ")}>
                  {" "}
                  <button
                    className={[
                      "flex-1 rounded-full px-4 py-2 text-sm font-medium text-gray-600 ring-1 ring-gray-200 transition hover:bg-gray-100 dark:text-gray-300 dark:ring-white/10 dark:hover:bg-white/5",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(oncancel.value)}
                  >
                    {" Cancel "}
                  </button>{" "}
                  <button
                    className={[
                      "flex-1 rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(onconfirm.value)}
                  >
                    {" Remove "}
                  </button>{" "}
                </div>{" "}
              </>
            )}
          />
        </>
      ),
      exposed: {},
    };
  });
}
