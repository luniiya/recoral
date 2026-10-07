/* @refresh reset */
import React from "react";
import {
  prop,
  useComponent,
  eventHandler,
  type Snippet,
  textValue,
} from "$lib/reactivity";
import Dialog from "./Dialog";
interface Props {
  message: Snippet;
  confirmLabel: string;
  cancelLabel?: string;
  // Red for anything destructive/irreversible (delete, trash), the app's
  // own accent color otherwise (still a real confirm, just not a "you
  // might lose this forever" one), matching the rest of the app's
  // red-means-destructive convention.
  danger?: boolean;
  onconfirm: () => void;
  onclose: () => void;
}
export type ConfirmDialogHandle = {};
export default function ConfirmDialog(
  __incoming: Props & {
    ref?: React.Ref<ConfirmDialogHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let message = prop<Props["message"]>(__props, "message", undefined, false),
      confirmLabel = prop<Props["confirmLabel"]>(
        __props,
        "confirmLabel",
        undefined,
        false,
      ),
      cancelLabel = prop<Exclude<Props["cancelLabel"], undefined>>(
        __props,
        "cancelLabel",
        "Cancel",
        false,
      ),
      danger = prop<Exclude<Props["danger"], undefined>>(
        __props,
        "danger",
        false,
        false,
      ),
      onconfirm = prop<Props["onconfirm"]>(
        __props,
        "onconfirm",
        undefined,
        false,
      ),
      onclose = prop<Props["onclose"]>(__props, "onclose", undefined, false);
    return {
      render: () => (
        <>
          {" "}
          {/*  Shared "are you sure?" popup: a message plus a Cancel/confirm button
                     pair, the same shape this app already repeats for every destructive or
                     semi-destructive action (delete, trash, retranscribe, bulk delete).
                     Wraps the generic Dialog shell, not a replacement for it, Dialog is
                     still the right choice directly for anything that isn't this exact
                     confirm/cancel shape (FilterPanel, TagRemoveConfirm's richer content).  */}{" "}
          <Dialog
            onclose={onclose.value}
            children={() => (
              <>
                {" "}
                <p
                  className={["mb-4 text-sm text-gray-900 dark:text-gray-100"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  {message.value()}{" "}
                </p>{" "}
                <div className={["flex gap-2"].filter(Boolean).join(" ")}>
                  {" "}
                  <button
                    className={[
                      "flex-1 rounded-full px-4 py-2 text-sm font-medium text-gray-600 ring-1 ring-gray-200 transition hover:bg-gray-100 dark:text-gray-300 dark:ring-white/10 dark:hover:bg-white/5",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(onclose.value)}
                  >
                    {" "}
                    {cancelLabel.value}{" "}
                  </button>{" "}
                  <button
                    className={[
                      "flex-1 rounded-full px-4 py-2 text-sm font-semibold text-white transition\n\t\t\t\t" +
                        textValue(
                          danger.value
                            ? "bg-red-600 hover:bg-red-700"
                            : "bg-accent-500 hover:bg-accent-600",
                        ),
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(onconfirm.value)}
                  >
                    {" "}
                    {confirmLabel.value}{" "}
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
