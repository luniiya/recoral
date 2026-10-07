/* @refresh reset */
import React from "react";
import { derived, prop, useComponent } from "$lib/reactivity";
import { validatePassword } from "@recoral/shared";
interface Props {
  password: string;
  // Settings.requireStrongPasswords: nothing to show at all if the admin
  // has relaxed this server-wide, any password is accepted either way.
  requireStrong: boolean;
}
export type PasswordStrengthHintHandle = {};
export default function PasswordStrengthHint(
  __incoming: Props & {
    ref?: React.Ref<PasswordStrengthHintHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let password = prop<Props["password"]>(
        __props,
        "password",
        undefined,
        false,
      ),
      requireStrong = prop<Props["requireStrong"]>(
        __props,
        "requireStrong",
        undefined,
        false,
      );
    let check = derived(() =>
      validatePassword(password.value, requireStrong.value),
    );
    return {
      render: () => (
        <>
          {" "}
          {/*  Same visual language as PasswordMatchHint right next to it: without this,
                     "Passwords match" was the only feedback on screen, so a weak-but-matching
                     password looked completely fine right up until a surprise error on
                     submit, with no earlier indication a complexity rule even existed.  */}{" "}
          {requireStrong.value && password.value ? (
            <>
              {" "}
              {check.value.valid ? (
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
                    {" Meets password requirements "}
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
                    </svg>{" "}
                    {check.value.reason}{" "}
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
