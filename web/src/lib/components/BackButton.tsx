/* @refresh reset */
import React from "react";
import {
  prop,
  useComponent,
  eventHandler,
  Anchor,
  textValue,
} from "$lib/reactivity";

type Props = {
  href?: string;
  mobileHref?: string;
  desktopHref?: string;
  onclick?: () => void;
  label?: string;
};
export type BackButtonHandle = {};
export default function BackButton(
  __incoming: Props & {
    ref?: React.Ref<BackButtonHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let href = prop<Props["href"]>(__props, "href", undefined, false),
      mobileHref = prop<Props["mobileHref"]>(
        __props,
        "mobileHref",
        undefined,
        false,
      ),
      desktopHref = prop<Props["desktopHref"]>(
        __props,
        "desktopHref",
        undefined,
        false,
      ),
      onclick = prop<Props["onclick"]>(__props, "onclick", undefined, false),
      label = prop<Exclude<Props["label"], undefined>>(
        __props,
        "label",
        "Back",
        false,
      );
    const linkClass =
      "flex size-8 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5";
    return {
      render: () =>
        (() => {
          const arrow = () => (
            <>
              {" "}
              <svg
                viewBox={"0 0 24 24"}
                fill={"none"}
                stroke={"currentColor"}
                strokeWidth={"1.8"}
                className={["size-4"].filter(Boolean).join(" ")}
              >
                {" "}
                <path
                  strokeLinecap={"round"}
                  strokeLinejoin={"round"}
                  d={"M15 18l-6-6 6-6"}
                ></path>{" "}
              </svg>{" "}
            </>
          );
          return (
            <>
              {" "}
              {mobileHref.value && desktopHref.value ? (
                <>
                  {" "}
                  {/*  Account/Library are mobile-only landing pages (bottom nav), the sidebar
                                 covers their job on desktop, so "back" needs a different destination
                                 per breakpoint rather than one hardcoded href.  */}{" "}
                  <Anchor
                    href={mobileHref.value}
                    aria-label={label.value}
                    className={[textValue(linkClass) + " md:hidden"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {arrow()}
                  </Anchor>{" "}
                  <Anchor
                    href={desktopHref.value}
                    aria-label={label.value}
                    className={[textValue(linkClass) + " hidden md:flex"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {arrow()}
                  </Anchor>{" "}
                </>
              ) : (
                <>
                  {href.value ? (
                    <>
                      {" "}
                      <Anchor
                        href={href.value}
                        aria-label={label.value}
                        className={[linkClass].filter(Boolean).join(" ")}
                      >
                        {arrow()}
                      </Anchor>{" "}
                    </>
                  ) : (
                    <>
                      {" "}
                      <button
                        type={"button"}
                        aria-label={label.value}
                        className={[linkClass].filter(Boolean).join(" ")}
                        onClick={eventHandler(onclick.value)}
                      >
                        {arrow()}
                      </button>{" "}
                    </>
                  )}
                </>
              )}
            </>
          );
        })(),
      exposed: {},
    };
  });
}
