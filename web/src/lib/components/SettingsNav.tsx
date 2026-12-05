/* @refresh reset */
import React from "react";
import { useComponent, Anchor, textValue } from "$lib/reactivity";
import { page } from "$lib/router";
import { onboarding } from "$lib/onboarding";
type IconPart =
  | {
      type: "path";
      d: string;
    }
  | {
      type: "circle";
      cx: number;
      cy: number;
      r: number;
    };
export type SettingsNavHandle = {};
export default function SettingsNav(
  __incoming: Record<string, never> & {
    ref?: React.Ref<SettingsNavHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    const items: {
      href: string;
      label: string;
      icon: IconPart[];
    }[] = [
      {
        href: "/settings",
        label: "Account",
        icon: [
          { type: "circle", cx: 12, cy: 8, r: 3.2 },
          { type: "path", d: "M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6" },
        ],
      },
      {
        href: "/settings/sessions",
        label: "Sessions",
        icon: [
          {
            type: "path",
            d: "M5 4.5h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z",
          },
          { type: "path", d: "M3 16.5h15" },
        ],
      },
      {
        href: "/settings/appearance",
        label: "Appearance",
        icon: [
          { type: "circle", cx: 9, cy: 9, r: 3.2 },
          { type: "circle", cx: 15, cy: 9, r: 3.2 },
          { type: "circle", cx: 12, cy: 15, r: 3.2 },
        ],
      },
      {
        href: "/settings/features",
        label: "Features",
        icon: [
          {
            type: "path",
            d: "M12 3.5l1.9 4.6 4.6 1.9-4.6 1.9L12 16.5l-1.9-4.6L5.5 10l4.6-1.9Z",
          },
          { type: "path", d: "M18 15.5v4M16 17.5h4" },
        ],
      },
      {
        href: "/settings/import",
        label: "Import",
        icon: [
          { type: "path", d: "M12 4v10m0 0-3.5-3.5M12 14l3.5-3.5" },
          { type: "path", d: "M5 16v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" },
        ],
      },
      {
        href: "/settings/export",
        label: "Export",
        icon: [
          { type: "path", d: "M12 14V4m0 0 3.5 3.5M12 4 8.5 7.5" },
          { type: "path", d: "M5 16v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" },
        ],
      },
    ];
    // Offline mode: sessions, Takeout import and export all live on a server.
    const visibleItems = () =>
      onboarding.isOffline
        ? items.filter((i) => i.href === "/settings" || i.href === "/settings/appearance" || i.href === "/settings/features")
        : items;
    function isActive(href: string) {
      return page.url.pathname === href;
    }
    return {
      render: () =>
        (() => {
          const icon = (parts: IconPart[]) => (
            <>
              {" "}
              <svg
                viewBox={"0 0 24 24"}
                fill={"none"}
                stroke={"currentColor"}
                strokeWidth={"1.8"}
                className={["size-5 shrink-0"].filter(Boolean).join(" ")}
              >
                {" "}
                {parts.map((part, i) => (
                  <React.Fragment key={i}>
                    {
                      <>
                        {" "}
                        {part.type === "circle" ? (
                          <>
                            {" "}
                            <circle
                              cx={part.cx}
                              cy={part.cy}
                              r={part.r}
                            ></circle>{" "}
                          </>
                        ) : (
                          <>
                            {" "}
                            <path
                              strokeLinecap={"round"}
                              strokeLinejoin={"round"}
                              d={part.d}
                            ></path>{" "}
                          </>
                        )}{" "}
                      </>
                    }
                  </React.Fragment>
                ))}{" "}
              </svg>{" "}
            </>
          );
          return (
            <>
              {" "}
              <nav
                className={[
                  "hidden h-full w-56 shrink-0 flex-col gap-1 overflow-y-auto px-3 py-6 md:flex",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                {visibleItems().map((item, __index) => (
                  <React.Fragment key={item.href}>
                    {
                      <>
                        {" "}
                        <Anchor
                          href={item.href}
                          className={[
                            "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition\n\t\t\t\t" +
                              textValue(
                                isActive(item.href)
                                  ? "bg-accent-50 text-accent-700 dark:bg-accent-500/15 dark:text-accent-400"
                                  : "text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5",
                              ),
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          {icon(item.icon)} {item.label}{" "}
                        </Anchor>{" "}
                      </>
                    }
                  </React.Fragment>
                ))}{" "}
              </nav>{" "}
              <nav
                className={[
                  "flex gap-2 overflow-x-auto border-b border-gray-200 px-4 py-3 md:hidden dark:border-white/10",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                {visibleItems().map((item, __index) => (
                  <React.Fragment key={item.href}>
                    {
                      <>
                        {" "}
                        <Anchor
                          href={item.href}
                          className={[
                            "flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap transition\n\t\t\t\t" +
                              textValue(
                                isActive(item.href)
                                  ? "bg-accent-500 text-white"
                                  : "text-gray-600 ring-1 ring-gray-200 dark:text-gray-300 dark:ring-white/10",
                              ),
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          {icon(item.icon)} {item.label}{" "}
                        </Anchor>{" "}
                      </>
                    }
                  </React.Fragment>
                ))}{" "}
              </nav>
            </>
          );
        })(),
      exposed: {},
    };
  });
}
