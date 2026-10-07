/* @refresh reset */
import React from "react";
import { prop, useComponent, textValue } from "$lib/reactivity";
interface Props {
  name: string;
  avatar: string | null;
  size?: string;
}
export type AvatarHandle = {};
export default function Avatar(
  __incoming: Props & {
    ref?: React.Ref<AvatarHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let name = prop<Props["name"]>(__props, "name", undefined, false),
      avatar = prop<Props["avatar"]>(__props, "avatar", undefined, false),
      size = prop<Exclude<Props["size"], undefined>>(
        __props,
        "size",
        "size-8",
        false,
      );
    return {
      render: () => (
        <>
          {" "}
          <div
            className={[
              textValue(size.value) +
                " shrink-0 overflow-hidden rounded-full bg-accent-500 text-white",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            {avatar.value ? (
              <>
                {" "}
                <img
                  src={avatar.value}
                  alt={name.value}
                  className={["size-full object-cover"]
                    .filter(Boolean)
                    .join(" ")}
                />{" "}
              </>
            ) : (
              <>
                {" "}
                <span
                  className={[
                    "flex size-full items-center justify-center text-center leading-none font-medium uppercase",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  {name.value[0] ?? "?"}{" "}
                </span>{" "}
              </>
            )}{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
