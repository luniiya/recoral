/* @refresh reset */
import React from "react";
import { prop, useComponent, Anchor } from "$lib/reactivity";
import LogoWordmark from "./LogoWordmark";
interface Props {
  class?: string;
}
export type HeaderBrandHandle = {};
export default function HeaderBrand(
  __incoming: Props & {
    ref?: React.Ref<HeaderBrandHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let className = prop<Exclude<Props["class"], undefined>>(
      __props,
      "class",
      "flex items-center gap-2.5",
      false,
    );
    return {
      render: () => (
        <>
          {" "}
          <Anchor
            href={"/"}
            className={[className.value].filter(Boolean).join(" ")}
          >
            {" "}
            <LogoWordmark />{" "}
          </Anchor>
        </>
      ),
      exposed: {},
    };
  });
}
