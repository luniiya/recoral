/* @refresh reset */
import React from "react";
import {
  derived,
  reactiveEffect,
  useComponent,
  eventHandler,
  textValue,
  Input,
} from "$lib/reactivity";
import { page } from "$lib/router";
import { filterPanelStore } from "$lib/filterPanel";
import { recordingsStore } from "$lib/recordings";
import { subtagIds } from "$lib/tagPath";
import { tagsStore } from "$lib/tags";
import Dialog from "./Dialog";
import TagChips from "./TagChips";
export type FilterPanelHandle = {};
export default function FilterPanel(
  __incoming: Record<string, never> & {
    ref?: React.Ref<FilterPanelHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    const searchFieldOptions = [
      { key: "title", label: "Title" },
      { key: "description", label: "Description" },
      { key: "transcript", label: "Transcript" },
    ] as const;
    let dateActive = derived(
      () =>
        recordingsStore.dateFrom !== null || recordingsStore.dateTo !== null,
    );
    let count = derived(
      () => recordingsStore.selectedTagIds.length + (dateActive.value ? 1 : 0),
    );
    reactiveEffect(() => {
      page.url.pathname;
      filterPanelStore.set(false);
    });
    function setFrom(value: string) {
      recordingsStore.setDateRange(value || null, recordingsStore.dateTo);
    }
    function setTo(value: string) {
      recordingsStore.setDateRange(recordingsStore.dateFrom, value || null);
    }
    function toggleTagCascade(tagId: string) {
      const tag = tagsStore.list.find((t) => t.id === tagId);
      if (!tag) return;
      recordingsStore.toggleFilterTagGroup(subtagIds(tag, tagsStore.list));
    }
    function setSearchField(
      field: "title" | "description" | "transcript",
      value: boolean,
    ) {
      recordingsStore.setSearchFields({
        ...recordingsStore.searchFields,
        [field]: value,
      });
    }
    return {
      render: () => (
        <>
          {" "}
          <div className={["relative"].filter(Boolean).join(" ")}>
            {" "}
            <button
              aria-label={"Filter"}
              title={"Filter"}
              className={[
                "relative flex size-7 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-black/5 dark:text-gray-400 dark:hover:bg-white/10",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={eventHandler(() =>
                filterPanelStore.set(!filterPanelStore.open),
              )}
            >
              {" "}
              <svg
                viewBox={"0 0 24 24"}
                fill={"none"}
                stroke={"currentColor"}
                strokeWidth={"1.8"}
                className={["size-4.5"].filter(Boolean).join(" ")}
              >
                {" "}
                <path
                  strokeLinecap={"round"}
                  d={"M4 6h16M8 12h8M11 18h2"}
                ></path>{" "}
              </svg>{" "}
              {count.value > 0 ? (
                <>
                  {" "}
                  <span
                    className={[
                      "absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-accent-500 text-[10px] font-semibold text-white",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    {count.value}{" "}
                  </span>{" "}
                </>
              ) : null}{" "}
            </button>{" "}
            {filterPanelStore.open ? (
              <>
                {" "}
                <Dialog
                  onclose={() => filterPanelStore.set(false)}
                  maxWidth={"max-w-sm"}
                  centered={true}
                  children={() => (
                    <>
                      {" "}
                      <div
                        className={["flex flex-col gap-5 text-left"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <div
                          className={["flex items-center justify-between"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <span
                            className={[
                              "text-sm font-medium text-gray-900 dark:text-gray-100",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {"Filter"}
                          </span>{" "}
                          <div
                            className={["flex items-center gap-3"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            {count.value > 0 ? (
                              <>
                                {" "}
                                <button
                                  className={[
                                    "text-xs text-accent-600 hover:underline dark:text-accent-400",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                  onClick={eventHandler(() =>
                                    recordingsStore.clearFilters(),
                                  )}
                                >
                                  {" Clear all "}
                                </button>{" "}
                              </>
                            ) : null}{" "}
                            <button
                              aria-label={"Close filter panel"}
                              className={[
                                "flex size-6 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 dark:hover:bg-white/10",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              onClick={eventHandler(() =>
                                filterPanelStore.set(false),
                              )}
                            >
                              {" "}
                              <svg
                                viewBox={"0 0 24 24"}
                                fill={"none"}
                                stroke={"currentColor"}
                                strokeWidth={"2"}
                                className={["size-3.5"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {" "}
                                <path
                                  strokeLinecap={"round"}
                                  d={"M5 5l14 14M19 5 5 19"}
                                ></path>{" "}
                              </svg>{" "}
                            </button>{" "}
                          </div>{" "}
                        </div>{" "}
                        <div
                          className={["flex flex-col gap-2"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <span
                            className={["form-label"].filter(Boolean).join(" ")}
                          >
                            {"Search in"}
                          </span>{" "}
                          <div
                            className={["flex flex-wrap gap-1.5"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            {searchFieldOptions.map((opt, __index) => (
                              <React.Fragment key={opt.key}>
                                {(() => {
                                  const active =
                                    recordingsStore.searchFields[opt.key];
                                  return (
                                    <>
                                      {" "}
                                      <button
                                        type={"button"}
                                        aria-pressed={active}
                                        className={[
                                          "rounded-full px-3 py-1 text-xs font-medium transition-all duration-100 ease-out active:scale-90\n\t\t\t\t\t\t\t\t\t" +
                                            textValue(
                                              active
                                                ? "bg-accent-50 text-accent-700 ring-1 ring-accent-200 dark:bg-accent-500/15 dark:text-accent-400 dark:ring-accent-500/30"
                                                : "text-gray-500 ring-1 ring-gray-200 hover:bg-gray-100 dark:text-gray-400 dark:ring-white/10 dark:hover:bg-white/5",
                                            ),
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                        onClick={eventHandler(() =>
                                          setSearchField(opt.key, !active),
                                        )}
                                      >
                                        {" "}
                                        {opt.label}{" "}
                                      </button>{" "}
                                    </>
                                  );
                                })()}
                              </React.Fragment>
                            ))}{" "}
                          </div>{" "}
                        </div>{" "}
                        <div
                          className={["flex flex-col gap-2"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <span
                            className={["form-label"].filter(Boolean).join(" ")}
                          >
                            {"Date range"}
                          </span>{" "}
                          <div
                            className={["flex items-center gap-2"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <Input
                              type={"date"}
                              value={recordingsStore.dateFrom ?? ""}
                              max={recordingsStore.dateTo ?? undefined}
                              className={["form-input min-w-0 flex-1"]
                                .filter(Boolean)
                                .join(" ")}
                              onNativeChange={eventHandler((e) =>
                                setFrom(e.currentTarget.value),
                              )}
                            />{" "}
                            <span
                              className={["shrink-0 text-xs text-gray-400"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {"to"}
                            </span>{" "}
                            <Input
                              type={"date"}
                              value={recordingsStore.dateTo ?? ""}
                              min={recordingsStore.dateFrom ?? undefined}
                              className={["form-input min-w-0 flex-1"]
                                .filter(Boolean)
                                .join(" ")}
                              onNativeChange={eventHandler((e) =>
                                setTo(e.currentTarget.value),
                              )}
                            />{" "}
                          </div>{" "}
                        </div>{" "}
                        <div
                          className={["flex min-h-0 flex-col gap-2"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <span
                            className={["form-label"].filter(Boolean).join(" ")}
                          >
                            {"Tags"}
                          </span>{" "}
                          {tagsStore.list.length > 0 ? (
                            <>
                              {" "}
                              {/*  Capped and independently scrollable so a large tag list
                                                         doesn't push the header/close button or date range out of
                                                         reach; Dialog's own max-h-[85vh] is just a last-resort safety
                                                         net on top of this, not the primary fix.  */}{" "}
                              <div
                                className={["max-h-48 overflow-y-auto pr-1"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {" "}
                                <TagChips
                                  tags={tagsStore.list}
                                  allTags={tagsStore.list}
                                  selected={recordingsStore.selectedTagIds}
                                  ontoggle={toggleTagCascade}
                                />{" "}
                              </div>{" "}
                            </>
                          ) : (
                            <>
                              {" "}
                              <p
                                className={["text-xs text-gray-400"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {"No tags yet"}
                              </p>{" "}
                            </>
                          )}{" "}
                        </div>{" "}
                      </div>{" "}
                    </>
                  )}
                />{" "}
              </>
            ) : null}{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
