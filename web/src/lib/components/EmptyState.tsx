/* @refresh reset */
import React from "react";
import { prop, useComponent } from "$lib/reactivity";

type Props = { message: string };
export type EmptyStateHandle = {};
export default function EmptyState(
  __incoming: Props & {
    ref?: React.Ref<EmptyStateHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let message = prop<Props["message"]>(__props, "message", undefined, false);
    return {
      render: () => (
        <>
          {" "}
          <div
            className={[
              "card border-dashed p-8 text-center text-sm text-gray-400",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {message.value}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
