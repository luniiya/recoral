/* @refresh reset */
import React from "react";
import {
  reactiveEffect,
  onMount,
  prop,
  useComponent,
  Anchor,
  textValue,
} from "$lib/reactivity";
import { goto } from "$lib/router";
import { page } from "$lib/router";
import { navIcons } from "$lib/navIcons";
import {
  dispatchVimKey,
  shouldHandleSidebarKey,
  type VimKeyBindings,
} from "$lib/vimKeyGate";
import { vimZone } from "$lib/vimZone";
import ServerStatus from "./ServerStatus";
interface Props {
  // Auto-collapses to icon-only on desktop widths too narrow to fit
  // sidebar + list rail + detail panel side by side without cramping the
  // detail view, see (app)/(main)/Layout.tsx and detailPanel.ts.
  collapsed?: boolean;
}
export type SidebarHandle = {};
export default function Sidebar(
  __incoming: Props & {
    ref?: React.Ref<SidebarHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let collapsed = prop<Exclude<Props["collapsed"], undefined>>(
      __props,
      "collapsed",
      false,
      false,
    );
    const items = [
      { href: "/", label: "Recordings", ...navIcons.recordings },
      { href: "/favourites", label: "Favourites", ...navIcons.favourites },
      { href: "/tags", label: "Tags", ...navIcons.tags },
      { href: "/archive", label: "Archive", ...navIcons.archive },
      { href: "/bin", label: "Bin", ...navIcons.bin },
    ];
    const selectItem = () => {
      const target = items[vimZone.sidebarCursorIndex];
      vimZone.focusList();
      if (target) goto(target.href);
      return true;
    };
    const bindings: VimKeyBindings = {
      j: () => {
        vimZone.setSidebarCursorIndex(
          Math.min(items.length - 1, vimZone.sidebarCursorIndex + 1),
        );
        return true;
      },
      k: () => {
        vimZone.setSidebarCursorIndex(
          Math.max(0, vimZone.sidebarCursorIndex - 1),
        );
        return true;
      },
      l: selectItem,
      Enter: selectItem,
      " ": selectItem,
    };
    onMount(() => {
      function onKeydown(event: KeyboardEvent) {
        if (!shouldHandleSidebarKey(event)) return;
        dispatchVimKey(event, bindings);
      }
      window.addEventListener("keydown", onKeydown);
      return () => window.removeEventListener("keydown", onKeydown);
    });
    reactiveEffect(() => {
      if (!vimZone.sidebarFocused) return;
      const index = items.findIndex((item) => item.href === page.url.pathname);
      if (index !== -1) vimZone.setSidebarCursorIndex(index);
    });
    return {
      render: () => (
        <>
          {" "}
          <nav
            className={[
              "hidden h-full shrink-0 flex-col gap-1 overflow-y-auto px-3 py-6 transition-[width] duration-300 md:flex\n\t\t" +
                textValue(collapsed.value ? "w-16" : "w-56"),
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            {items.map((item, index) => (
              <React.Fragment key={item.href}>
                {(() => {
                  const active = page.url.pathname === item.href;
                  const vimCursor =
                    vimZone.enabled &&
                    vimZone.sidebarFocused &&
                    vimZone.sidebarCursorIndex === index;
                  return (
                    <>
                      {" "}
                      <Anchor
                        href={item.href}
                        title={collapsed.value ? item.label : undefined}
                        className={[
                          "relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition\n\t\t\t\t" +
                            textValue(collapsed.value ? "justify-center" : "") +
                            "\n\t\t\t\t" +
                            textValue(
                              active
                                ? "bg-accent-50 text-accent-700 dark:bg-accent-500/15 dark:text-accent-400"
                                : "text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5",
                            ),
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        {vimCursor ? (
                          <>
                            {" "}
                            {/*  Same green gutter-marker cursor as RecordingCard, see there.  */}{" "}
                            <span
                              className={[
                                "absolute top-1/2 left-1 h-5 w-1 -translate-y-1/2 rounded-full bg-green-500",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            ></span>{" "}
                          </>
                        ) : null}{" "}
                        <svg
                          viewBox={"0 0 24 24"}
                          fill={item.stroke ? "none" : "currentColor"}
                          stroke={item.stroke ? "currentColor" : "none"}
                          strokeWidth={item.stroke ? "1.8" : "0"}
                          strokeLinecap={"round"}
                          strokeLinejoin={"round"}
                          className={["size-5 shrink-0"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <path d={item.path}></path>{" "}
                        </svg>{" "}
                        {!collapsed.value ? <> {item.label} </> : null}{" "}
                      </Anchor>{" "}
                    </>
                  );
                })()}
              </React.Fragment>
            ))}{" "}
            <div className={["flex-1"].filter(Boolean).join(" ")}></div>{" "}
            {!collapsed.value ? (
              <>
                {" "}
                <ServerStatus />{" "}
              </>
            ) : null}{" "}
          </nav>
        </>
      ),
      exposed: {},
    };
  });
}
