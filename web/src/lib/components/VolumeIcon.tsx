/* @refresh reset */
import React from "react";
import { prop, useComponent } from "$lib/reactivity";
interface Props {
  muted: boolean;
  gain: number;
  position: number;
  class?: string;
}
export type VolumeIconHandle = {};
export default function VolumeIcon(
  __incoming: Props & {
    ref?: React.Ref<VolumeIconHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let muted = prop<Props["muted"]>(__props, "muted", undefined, false),
      gain = prop<Props["gain"]>(__props, "gain", undefined, false),
      position = prop<Props["position"]>(__props, "position", undefined, false),
      className = prop<Exclude<Props["class"], undefined>>(
        __props,
        "class",
        "size-4.5",
        false,
      );
    return {
      render: () => (
        <>
          {" "}
          {muted.value || gain.value === 0 ? (
            <>
              {" "}
              <svg
                viewBox={"0 0 24 24"}
                fill={"none"}
                stroke={"currentColor"}
                strokeWidth={"1.8"}
                className={[className.value].filter(Boolean).join(" ")}
              >
                {" "}
                <path
                  strokeLinecap={"round"}
                  strokeLinejoin={"round"}
                  d={"M11 5 6 9H3v6h3l5 4V5Z"}
                ></path>{" "}
                <path
                  strokeLinecap={"round"}
                  d={"m16 9 5 6m0-6-5 6"}
                ></path>{" "}
              </svg>{" "}
            </>
          ) : (
            <>
              {position.value < 0.5 ? (
                <>
                  {" "}
                  <svg
                    viewBox={"0 0 24 24"}
                    fill={"none"}
                    stroke={"currentColor"}
                    strokeWidth={"1.8"}
                    className={[className.value].filter(Boolean).join(" ")}
                  >
                    {" "}
                    <path
                      strokeLinecap={"round"}
                      strokeLinejoin={"round"}
                      d={"M11 5 6 9H3v6h3l5 4V5Z"}
                    ></path>{" "}
                    <path
                      strokeLinecap={"round"}
                      d={"M16.5 9.5a5 5 0 0 1 0 5"}
                    ></path>{" "}
                  </svg>{" "}
                </>
              ) : (
                <>
                  {" "}
                  <svg
                    viewBox={"0 0 24 24"}
                    fill={"none"}
                    stroke={"currentColor"}
                    strokeWidth={"1.8"}
                    className={[className.value].filter(Boolean).join(" ")}
                  >
                    {" "}
                    <path
                      strokeLinecap={"round"}
                      strokeLinejoin={"round"}
                      d={"M11 5 6 9H3v6h3l5 4V5Z"}
                    ></path>{" "}
                    <path
                      strokeLinecap={"round"}
                      d={"M16.5 9.5a5 5 0 0 1 0 5M19 7a9 9 0 0 1 0 10"}
                    ></path>{" "}
                  </svg>{" "}
                </>
              )}
            </>
          )}
        </>
      ),
      exposed: {},
    };
  });
}
