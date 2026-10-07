/* @refresh reset */
import React from "react";
import { prop, useComponent, textValue } from "$lib/reactivity";
interface Props {
  size?: string;
}
export type RecoralColoredLogoHandle = {};
export default function RecoralColoredLogo(
  __incoming: Props & {
    ref?: React.Ref<RecoralColoredLogoHandle>;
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
          <img
            src={"/logo-colored.png"}
            alt={"recoral"}
            className={[textValue(size.value) + " shrink-0 object-contain"]
              .filter(Boolean)
              .join(" ")}
          />
        </>
      ),
      exposed: {},
    };
  });
}
