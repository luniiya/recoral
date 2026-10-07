/* @refresh reset */
import React from "react";
import { useComponent, Anchor } from "$lib/reactivity";
import { navIcons } from "$lib/navIcons";
export type LibraryPageHandle = {};
export default function LibraryPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<LibraryPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    const items = [
      {
        href: "/tags",
        label: "Tags",
        description: "Browse recordings by tag",
        ...navIcons.tags,
      },
      {
        href: "/archive",
        label: "Archive",
        description: "Recordings you’ve tucked away",
        ...navIcons.archive,
      },
      {
        href: "/bin",
        label: "Bin",
        description: "Deleted for good after 30 days",
        ...navIcons.bin,
      },
    ];
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>{"recoral - Library"}</title>{" "}
          </>{" "}
          <div
            className={[
              "mx-auto h-full max-w-xl overflow-y-auto px-6 pt-10 pb-36 md:pb-10",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <h1
              className={[
                "mb-6 text-lg font-semibold text-gray-900 dark:text-gray-100",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {"Library"}
            </h1>{" "}
            <div className={["flex flex-col gap-3"].filter(Boolean).join(" ")}>
              {" "}
              {items.map((item, __index) => (
                <React.Fragment key={item.href}>
                  {
                    <>
                      {" "}
                      <Anchor
                        href={item.href}
                        className={[
                          "card flex w-full items-center gap-4 p-4 transition hover:bg-gray-50 dark:hover:bg-white/5",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <div
                          className={[
                            "flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-50 text-accent-600 dark:bg-accent-500/10 dark:text-accent-400",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <svg
                            viewBox={"0 0 24 24"}
                            fill={item.stroke ? "none" : "currentColor"}
                            stroke={item.stroke ? "currentColor" : "none"}
                            strokeWidth={item.stroke ? "1.8" : "0"}
                            strokeLinecap={"round"}
                            strokeLinejoin={"round"}
                            className={["size-5"].filter(Boolean).join(" ")}
                          >
                            {" "}
                            <path d={item.path}></path>{" "}
                          </svg>{" "}
                        </div>{" "}
                        <div
                          className={["min-w-0 flex-1"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <p
                            className={[
                              "text-sm font-medium text-gray-900 dark:text-gray-100",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {item.label}
                          </p>{" "}
                          <p
                            className={[
                              "text-sm text-gray-500 dark:text-gray-400",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {item.description}
                          </p>{" "}
                        </div>{" "}
                        <svg
                          viewBox={"0 0 24 24"}
                          fill={"none"}
                          stroke={"currentColor"}
                          strokeWidth={"1.8"}
                          className={[
                            "size-4 shrink-0 text-gray-300 dark:text-gray-600",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <path
                            strokeLinecap={"round"}
                            strokeLinejoin={"round"}
                            d={"M9 18l6-6-6-6"}
                          ></path>{" "}
                        </svg>{" "}
                      </Anchor>{" "}
                    </>
                  }
                </React.Fragment>
              ))}{" "}
            </div>{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
