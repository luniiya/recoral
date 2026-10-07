/* @refresh reset */
import React from "react";
import { prop, useComponent } from "$lib/reactivity";
interface Props {
  password: string;
  confirm: string;
}
export type PasswordMatchHintHandle = {};
export default function PasswordMatchHint(
  __incoming: Props & {
    ref?: React.Ref<PasswordMatchHintHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let password = prop<Props["password"]>(
        __props,
        "password",
        undefined,
        false,
      ),
      confirm = prop<Props["confirm"]>(__props, "confirm", undefined, false);
    return {
      render: () => (
        <>
          {" "}
          {confirm.value ? (
            <>
              {" "}
              {password.value === confirm.value ? (
                <>
                  {" "}
                  <p
                    className={[
                      "flex items-center gap-1.5 text-xs text-green-600 dark:text-green-400",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <svg
                      viewBox={"0 0 24 24"}
                      fill={"none"}
                      stroke={"currentColor"}
                      strokeWidth={"2"}
                      className={["size-3.5 shrink-0"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <path
                        strokeLinecap={"round"}
                        strokeLinejoin={"round"}
                        d={"M5 13l4.5 4.5L19 7.5"}
                      ></path>{" "}
                    </svg>
                    {" Passwords match "}
                  </p>{" "}
                </>
              ) : (
                <>
                  {" "}
                  <p
                    className={[
                      "flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <svg
                      viewBox={"0 0 24 24"}
                      fill={"none"}
                      stroke={"currentColor"}
                      strokeWidth={"2"}
                      className={["size-3.5 shrink-0"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <path
                        strokeLinecap={"round"}
                        strokeLinejoin={"round"}
                        d={"M6 6l12 12M18 6L6 18"}
                      ></path>{" "}
                    </svg>
                    {" Passwords don't match "}
                  </p>{" "}
                </>
              )}{" "}
            </>
          ) : null}
        </>
      ),
      exposed: {},
    };
  });
}
