/* @refresh reset */
import React from "react";
import {
  state,
  derived,
  reactiveEffect,
  useComponent,
  textValue,
} from "$lib/reactivity";
import DateSeparator from "$lib/components/DateSeparator";
import EmptyState from "$lib/components/EmptyState";
import FloatingVolumeControl from "$lib/components/FloatingVolumeControl";
import PullToRefresh from "$lib/components/PullToRefresh";
import RecordingCard from "$lib/components/RecordingCard";
import RecordingDetail from "$lib/components/RecordingDetail";
import { slideClose } from "$lib/motion";
import Scrubber from "$lib/components/Scrubber";
import VirtualTimeline from "$lib/components/VirtualTimeline";
import { buildScrubberSegments, buildTimeline } from "$lib/dateGroups";
import { detailPanelStore } from "$lib/detailPanel";
import { recordingDisplayTitle } from "$lib/format";
import { useListBackHandler } from "$lib/listBack";
import { isNativePlatform } from "$lib/platform";
import {
  hasActiveRecordingFilter,
  matchesRecordingFilter,
} from "$lib/recordingFilter";
import { recordingsStore } from "$lib/recordings";
import { useVimNav } from "$lib/vimNav";
export type ArchivePageHandle = {};
export default function ArchivePage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<ArchivePageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let scrollEl = state<HTMLDivElement | undefined>();
    let selectedId = state<string | null>(null);
    let visibleRecordings = derived(() =>
      recordingsStore.archived.filter((r) =>
        matchesRecordingFilter(r, {
          search: recordingsStore.search,
          searchFields: recordingsStore.searchFields,
          serverSearchIds: recordingsStore.serverSearchIds,
          tagIds: recordingsStore.selectedTagIds,
          dateFrom: recordingsStore.dateFrom,
          dateTo: recordingsStore.dateTo,
        }),
      ),
    );
    let selectedRecording = derived(
      () =>
        recordingsStore.archived.find((r) => r.id === selectedId.value) ?? null,
    );
    let timeline = derived(() => buildTimeline(visibleRecordings.value));
    let scrubberSegments = derived(() =>
      buildScrubberSegments(visibleRecordings.value),
    );
    let orderedIds = derived(() => visibleRecordings.value.map((r) => r.id));
    const vim = useVimNav({
      orderedIds: () => orderedIds.value,
      getSelectedId: () => selectedId.value,
      setSelectedId: (id) => (selectedId.value = id),
    });
    useListBackHandler(() => selectedId.value, vim.closeDetail);
    reactiveEffect(() => detailPanelStore.set(!!selectedRecording.value));
    reactiveEffect(() => () => detailPanelStore.set(false));
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>
              {selectedRecording.value
                ? recordingDisplayTitle(selectedRecording.value)
                : "recoral - Archive"}
            </title>{" "}
          </>{" "}
          <div className={["flex h-full"].filter(Boolean).join(" ")}>
            {" "}
            <div
              className={[
                "relative h-full w-full md:transition-[width] md:duration-300 " +
                  textValue(
                    selectedRecording.value
                      ? "md:w-[26rem] md:shrink-0"
                      : "md:w-full",
                  ),
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <div
                className={["no-native-scrollbar h-full overflow-y-auto"]
                  .filter(Boolean)
                  .join(" ")}
                ref={__scope.ref(3205, (__el) => {
                  scrollEl.value = __el ?? undefined;
                })}
              >
                {" "}
                <div
                  className={["mx-auto max-w-xl px-6 pt-10 pb-36 md:pb-10"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <h1
                    className={[
                      "mb-1 text-lg font-semibold text-gray-900 dark:text-gray-100",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {"Archive"}
                  </h1>{" "}
                  <p
                    className={["mb-5 text-xs font-medium text-gray-400"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    {recordingsStore.search.trim() ||
                    hasActiveRecordingFilter({
                      tagIds: recordingsStore.selectedTagIds,
                      dateFrom: recordingsStore.dateFrom,
                      dateTo: recordingsStore.dateTo,
                    }) ? (
                      <>
                        {" "}
                        {visibleRecordings.value.length}{" "}
                        {visibleRecordings.value.length === 1
                          ? "result"
                          : "results"}{" "}
                      </>
                    ) : (
                      <>
                        {" "}
                        {recordingsStore.archived.length}
                        {" archived "}
                      </>
                    )}{" "}
                  </p>{" "}
                  {timeline.value.length === 0 ? (
                    <>
                      {" "}
                      <EmptyState
                        message={
                          recordingsStore.archived.length > 0
                            ? "No recordings match your search"
                            : "Nothing archived yet"
                        }
                      />{" "}
                    </>
                  ) : (
                    <>
                      {" "}
                      <VirtualTimeline
                        timeline={timeline.value}
                        scrollEl={scrollEl.value}
                        ref={__scope.ref(4028, (__el) => {
                          vim.timelineRef = __el ?? undefined;
                        })}
                        recordingRow={(row) => (
                          <>
                            {" "}
                            <RecordingCard
                              recording={row.recording}
                              selected={selectedId.value === row.recording.id}
                              onselect={() =>
                                (selectedId.value = row.recording.id)
                              }
                              cursor={vim.cursorId === row.recording.id}
                              orderedIds={orderedIds.value}
                            />{" "}
                          </>
                        )}
                        separatorRow={(row) => (
                          <>
                            {" "}
                            <DateSeparator
                              level={row.kind}
                              label={row.label}
                            />{" "}
                          </>
                        )}
                      />{" "}
                    </>
                  )}{" "}
                </div>{" "}
              </div>{" "}
              <Scrubber
                scrollEl={scrollEl.value}
                segments={scrubberSegments.value}
              />{" "}
              {isNativePlatform() ? (
                <>
                  {" "}
                  <PullToRefresh
                    scrollEl={scrollEl.value}
                    onrefresh={() => recordingsStore.load()}
                  />{" "}
                </>
              ) : null}{" "}
            </div>{" "}
            {selectedRecording.value ? (
              <>
                {" "}
                <div
 data-detail-screen
                  className={[
                    "screen-in fixed inset-0 z-40 bg-white dark:bg-black md:static md:inset-auto md:z-auto md:min-w-0 md:flex-1 md:border-l md:border-gray-200 md:dark:border-white/10",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <RecordingDetail
                    recording={selectedRecording.value}
                    onclose={() => slideClose(() => (selectedId.value = null))}
                    ref={__scope.ref(4927, (__el) => {
                      vim.detailRef = __el ?? undefined;
                    })}
                  />{" "}
                </div>{" "}
              </>
            ) : null}{" "}
          </div>{" "}
          {!selectedRecording.value && recordingsStore.archived.length > 0 ? (
            <>
              {" "}
              <FloatingVolumeControl raised={true} />{" "}
            </>
          ) : null}
        </>
      ),
      exposed: {},
    };
  });
}
