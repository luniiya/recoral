/* @refresh reset */
import React from "react";
import { useComponent, eventHandler, Anchor, textValue } from "$lib/reactivity";
import { page } from "$lib/router";
import { auth } from "$lib/auth";
import { navIcons } from "$lib/navIcons";
import { tabTapStore } from "$lib/tabTap";
import Avatar from "./Avatar";
export type BottomNavHandle = {};
export default function BottomNav(
  __incoming: Record<string, never> & {
    ref?: React.Ref<BottomNavHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    const items = [
      { href: "/", label: "Recorder", ...navIcons.recordings },
      { href: "/favourites", label: "Favourites", ...navIcons.favourites },
      { href: "/library", label: "Library", ...navIcons.library },
    ];
    const librarySubPaths = ["/library", "/tags", "/archive", "/bin"];
    function isActive(href: string) {
      if (href === "/library")
        return librarySubPaths.includes(page.url.pathname);
      return page.url.pathname === href;
    }
    return {
      render: () => (
        <>
          {" "}
          <nav
            className={[
              "fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-gray-200 bg-white pb-[var(--safe-area-inset-bottom,env(safe-area-inset-bottom))] md:hidden dark:border-white/10 dark:bg-black",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            {items.map((item, __index) => (
              <React.Fragment key={item.href}>
                {
                  <>
                    {" "}
                    <Anchor
                      href={item.href}
                      className={[
                        "flex flex-1 flex-col items-center gap-1 py-2.5 text-xs font-medium\n\t\t\t\t" +
                          textValue(
                            isActive(item.href)
                              ? "text-accent-600 dark:text-accent-400"
                              : "text-gray-500 dark:text-gray-400",
                          ),
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler((e) => {
                        if (page.url.pathname !== item.href) return;
                        e.preventDefault();
                        tabTapStore.tap(item.href);
                      })}
                    >
                      {" "}
                      <svg
                        viewBox={"0 0 24 24"}
                        fill={item.stroke ? "none" : "currentColor"}
                        stroke={item.stroke ? "currentColor" : "none"}
                        strokeWidth={item.stroke ? "1.8" : "0"}
                        strokeLinecap={"round"}
                        strokeLinejoin={"round"}
                        className={["size-5.5"].filter(Boolean).join(" ")}
                      >
                        {" "}
                        <path d={item.path}></path>{" "}
                      </svg>{" "}
                      {item.label}{" "}
                    </Anchor>{" "}
                  </>
                }
              </React.Fragment>
            ))}{" "}
            <Anchor
              href={"/account"}
              className={[
                "flex flex-1 flex-col items-center gap-1 py-2.5 text-xs font-medium",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              {auth.user ? (
                <>
                  {" "}
                  <span
                    className={[
                      "rounded-full " +
                        textValue(
                          page.url.pathname === "/account"
                            ? "ring-2 ring-accent-500"
                            : "",
                        ),
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <Avatar
                      name={auth.user.username}
                      avatar={auth.user.avatar}
                      size={"size-5.5"}
                    />{" "}
                  </span>{" "}
                </>
              ) : null}{" "}
              <span
                className={[
                  page.url.pathname === "/account"
                    ? "text-accent-600 dark:text-accent-400"
                    : "text-gray-500 dark:text-gray-400",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" Account "}
              </span>{" "}
            </Anchor>{" "}
          </nav>
        </>
      ),
      exposed: {},
    };
  });
}
