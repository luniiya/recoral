/* @refresh reset */
import React from "react";
import { useComponent, Transition, textValue } from "$lib/reactivity";
import { bulkJobStore, type BulkJobKind } from "$lib/bulkJob";
export type BulkJobToastHandle = {};
export default function BulkJobToast(
  __incoming: Record<string, never> & {
    ref?: React.Ref<BulkJobToastHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    const LABELS: Record<BulkJobKind, string> = {
      trash: "Moving to bin",
      restore: "Restoring",
      archive: "Archiving",
      unarchive: "Unarchiving",
      favorite: "Adding to favourites",
      unfavorite: "Removing from favourites",
      addTag: "Adding tag",
      delete: "Deleting forever",
    };
    return {
      render: () => (
        <>
          {" "}
          {/*  Nautilus-style stacked progress toasts, bottom-left, desktop only (see
                     the compact single-fraction indicator that replaces the mobile Import
                     button instead, this has real room for one card per concurrent job).
                     Real progress, not simulated: each number here is the actual
                     processed/total off server/src/bulkJobs.ts, polled live, not a fake
                     counting-up animation.  */}{" "}
          <div
            className={[
              "pointer-events-none fixed bottom-6 left-6 z-30 hidden flex-col gap-2 md:flex",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            {bulkJobStore.jobs.map((job, __index) => (
              <React.Fragment key={job.id}>
                {
                  <>
                    {" "}
                    <Transition
                      kind="scale"
                      options={{ duration: 150, start: 0.9 }}
                    >
                      <div
                        className={[
                          "card pointer-events-auto flex w-64 flex-col gap-1.5 p-3 shadow-lg",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <div
                          className={[
                            "flex items-center gap-2 text-sm text-gray-900 dark:text-gray-100",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          {job.status === "processing" ? (
                            <>
                              {" "}
                              <svg
                                viewBox={"0 0 24 24"}
                                fill={"none"}
                                className={[
                                  "size-3.5 shrink-0 animate-spin text-accent-500",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {" "}
                                <circle
                                  cx={"12"}
                                  cy={"12"}
                                  r={"9"}
                                  stroke={"currentColor"}
                                  strokeWidth={"3"}
                                  strokeOpacity={"0.25"}
                                ></circle>{" "}
                                <path
                                  d={"M21 12a9 9 0 0 0-9-9"}
                                  stroke={"currentColor"}
                                  strokeWidth={"3"}
                                  strokeLinecap={"round"}
                                ></path>{" "}
                              </svg>{" "}
                            </>
                          ) : (
                            <>
                              {" "}
                              <svg
                                viewBox={"0 0 24 24"}
                                fill={"none"}
                                stroke={"currentColor"}
                                strokeWidth={"2"}
                                className={[
                                  "size-3.5 shrink-0 text-green-600 dark:text-green-500",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {" "}
                                <path
                                  strokeLinecap={"round"}
                                  strokeLinejoin={"round"}
                                  d={"M5 13l4.5 4.5L19 7.5"}
                                ></path>{" "}
                              </svg>{" "}
                            </>
                          )}{" "}
                          <span
                            className={["min-w-0 flex-1 truncate"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {LABELS[job.kind]}
                          </span>{" "}
                          <span
                            className={["shrink-0 tabular-nums text-gray-400"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {job.processed}
                            {"/"}
                            {job.total}
                          </span>{" "}
                        </div>{" "}
                        <div
                          className={[
                            "h-1 overflow-hidden rounded-full bg-gray-100 dark:bg-white/10",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <div
                            className={[
                              "h-full rounded-full bg-accent-500 transition-[width] duration-200",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            style={
                              {
                                width:
                                  textValue(
                                    job.total > 0
                                      ? (job.processed / job.total) * 100
                                      : 0,
                                  ) + "%",
                              } as React.CSSProperties
                            }
                          ></div>{" "}
                        </div>{" "}
                      </div>
                    </Transition>{" "}
                  </>
                }
              </React.Fragment>
            ))}{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
