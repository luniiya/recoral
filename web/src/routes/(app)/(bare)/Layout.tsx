/* @refresh reset */
import { page } from "$lib/router";
import React from "react";
import { prop, useComponent, type Snippet } from "$lib/reactivity";
import AvatarMenu from "$lib/components/AvatarMenu";
import BottomNav from "$lib/components/BottomNav";
import HeaderBrand from "$lib/components/HeaderBrand";
import StatusBarSpacer from "$lib/components/StatusBarSpacer";
import ThemeToggle from "$lib/components/ThemeToggle";

type Props = { children: Snippet };
export type BareLayoutHandle = {};
export default function BareLayout(
  __incoming: Props & {
    ref?: React.Ref<BareLayoutHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let children = prop<Snippet>(__props, "children", undefined, false);
    return {
      render: () => (
        <>
          {" "}
          <div
            className={[
              "flex h-dvh flex-col overflow-hidden bg-white dark:bg-black",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <StatusBarSpacer />{" "}
            <header
              className={[
                "flex h-16 shrink-0 items-center gap-3 border-b border-gray-200 px-6 dark:border-white/10",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <HeaderBrand class={"flex flex-1 items-center gap-2.5"} />{" "}
              <div
                className={["hidden items-center gap-3 md:flex"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <ThemeToggle /> <AvatarMenu />{" "}
              </div>{" "}
            </header>{" "}
            <div
              className={["flex min-h-0 flex-1 flex-col overflow-hidden"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <div
                key={page.url.pathname}
                className="flex min-h-0 flex-1 animate-fade-in flex-col"
              >
                {children.value()}
              </div>{" "}
            </div>{" "}
          </div>{" "}
          <BottomNav />
        </>
      ),
      exposed: {},
    };
  });
}
