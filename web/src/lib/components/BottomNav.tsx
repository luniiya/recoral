/* @refresh reset */
import React from "react";
import { useComponent, eventHandler, Anchor, textValue } from "$lib/reactivity";
import { page } from "$lib/router";
import { auth } from "$lib/auth";
import { navIcons } from "$lib/navIcons";
import { tabTapStore } from "$lib/tabTap";
import { keyboardStore } from "$lib/keyboard";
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
              // Material 3 navigation bar's pill indicator behind the active tab's
              // icon, but on the same white/black surface + divider as the top
              // bar, a tinted bar clashed with everything else on screen.
              "fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-gray-200 bg-white pb-[var(--safe-area-inset-bottom,env(safe-area-inset-bottom))] transition-[translate,opacity] duration-200 md:hidden dark:border-white/10 dark:bg-black",
              // Out of the way while typing (keyboard up).
              keyboardStore.open ? "pointer-events-none translate-y-full opacity-0" : "",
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
                        "flex flex-1 flex-col items-center gap-1 pt-3 pb-2.5 text-xs " +
                          textValue(
                            isActive(item.href)
                              ? "font-semibold text-gray-900 dark:text-gray-100"
                              : "font-medium text-gray-500 dark:text-gray-400",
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
                      <span
                        className={[
                          "flex h-8 w-16 items-center justify-center rounded-full transition-colors duration-200 " +
                            textValue(
                              isActive(item.href)
                                ? "animate-nav-pill bg-accent-500/20 text-accent-700 dark:bg-accent-400/25 dark:text-accent-400"
                                : "",
                            ),
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                      <svg
                        viewBox={"0 0 24 24"}
                        fill={item.stroke ? "none" : "currentColor"}
                        stroke={item.stroke ? "currentColor" : "none"}
                        strokeWidth={item.stroke ? "1.8" : "0"}
                        strokeLinecap={"round"}
                        strokeLinejoin={"round"}
                        className={
                          "size-6 " + (isActive(item.href) ? "animate-bounce-once" : "")
                        }
                      >
                        {" "}
                        <path d={item.path}></path>{" "}
                      </svg>{" "}
                      </span>{" "}
                      {item.label}{" "}
                    </Anchor>{" "}
                  </>
                }
              </React.Fragment>
            ))}{" "}
            <Anchor
              href={"/account"}
              className={[
                "flex flex-1 flex-col items-center gap-1 pt-3 pb-2.5 text-xs",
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
                      "flex h-8 w-16 items-center justify-center rounded-full transition-colors duration-200 " +
                        textValue(
                          page.url.pathname === "/account"
                            ? "animate-nav-pill bg-accent-500/20 dark:bg-accent-400/25"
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
                      size={"size-6"}
                    />{" "}
                  </span>{" "}
                </>
              ) : null}{" "}
              <span
                className={[
                  page.url.pathname === "/account"
                    ? "font-semibold text-gray-900 dark:text-gray-100"
                    : "font-medium text-gray-500 dark:text-gray-400",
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
