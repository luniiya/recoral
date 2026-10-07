/* @refresh reset */
import React from "react";
import { prop, useComponent, textValue } from "$lib/reactivity";
interface Props {
  size?: string;
}
export type RecoralAccentLogoHandle = {};
export default function RecoralAccentLogo(
  __incoming: Props & {
    ref?: React.Ref<RecoralAccentLogoHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let size = prop<Exclude<Props["size"], undefined>>(
      __props,
      "size",
      "size-7",
      false,
    );
    return {
      render: () => (
        <>
          {" "}
          <span
            role={"img"}
            aria-label={"recoral"}
            className={["logo-mark " + textValue(size.value) + " shrink-0"]
              .filter(Boolean)
              .join(" ")}
          ></span>
        </>
      ),
      exposed: {},
    };
  });
}
