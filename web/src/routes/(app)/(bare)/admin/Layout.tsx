/* @refresh reset */
import React from "react";
import { prop, useComponent, type Snippet } from "$lib/reactivity";
import { auth } from "$lib/auth";
import AdminNav from "$lib/components/AdminNav";
import BackButton from "$lib/components/BackButton";

type Props = { children: Snippet };
export type AdminLayoutHandle = {};
export default function AdminLayout(
  __incoming: Props & {
    ref?: React.Ref<AdminLayoutHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let children = prop<Snippet>(__props, "children", undefined, false);
    return {
      render: () => (
        <>
          {" "}
          {!auth.loading && auth.user && !auth.user.isAdmin ? (
            <>
              {" "}
              <div
                className={["flex min-h-0 flex-1 flex-col px-6 pt-6"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <div
                  className={["mb-6 flex items-center gap-3"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <BackButton
                    mobileHref={"/account"}
                    desktopHref={"/"}
                    label={"Back"}
                  />{" "}
                  <h1
                    className={[
                      "text-lg font-semibold text-gray-900 dark:text-gray-100",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {"Administration"}
                  </h1>{" "}
                </div>{" "}
                <div
                  className={["card p-8 text-center text-sm text-gray-400"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {"You don't have access to this page."}
                </div>{" "}
              </div>{" "}
            </>
          ) : (
            <>
              {!auth.loading ? (
                <>
                  {" "}
                  <div
                    className={["flex min-h-0 flex-1 flex-col md:flex-row"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <AdminNav />{" "}
                    <main
                      className={[
                        "flex min-h-0 flex-1 flex-col overflow-hidden",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <div
                        className={[
                          "flex items-center gap-3 px-6 pt-6 pb-6 md:pt-10",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <BackButton
                          mobileHref={"/account"}
                          desktopHref={"/"}
                          label={"Back"}
                        />{" "}
                        <h1
                          className={[
                            "text-lg font-semibold text-gray-900 dark:text-gray-100",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {"Administration"}
                        </h1>{" "}
                      </div>{" "}
                      <div
                        className={["min-h-0 flex-1"].filter(Boolean).join(" ")}
                      >
                        {" "}
                        {children.value()}{" "}
                      </div>{" "}
                    </main>{" "}
                  </div>{" "}
                </>
              ) : null}
            </>
          )}
        </>
      ),
      exposed: {},
    };
  });
}
