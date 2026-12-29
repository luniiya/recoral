/* @refresh reset */
import React from "react";
import {
  state,
  derived,
  reactiveEffect,
  useComponent,
  eventHandler,
  textValue,
} from "$lib/reactivity";
import DateSeparator from "$lib/components/DateSeparator";
import EmptyState from "$lib/components/EmptyState";
import FloatingVolumeControl from "$lib/components/FloatingVolumeControl";
import LiveRecordingPanel from "$lib/components/LiveRecordingPanel";
import PullToRefresh from "$lib/components/PullToRefresh";
import RecordingCard from "$lib/components/RecordingCard";
import RecordingDetail from "$lib/components/RecordingDetail";
import { slideClose, rememberMorphOrigin } from "$lib/motion";
import Scrubber from "$lib/components/Scrubber";
import VirtualTimeline from "$lib/components/VirtualTimeline";
import { buildScrubberSegments, buildTimeline } from "$lib/dateGroups";
import { detailPanelStore } from "$lib/detailPanel";
import { formatDuration, recordingDisplayTitle } from "$lib/format";
import { liveRecordingStore } from "$lib/liveRecording";
import { useListBackHandler } from "$lib/listBack";
import { outboxStore } from "$lib/outbox";
import { isNativePlatform } from "$lib/platform";
import {
  hasActiveRecordingFilter,
  matchesRecordingFilter,
} from "$lib/recordingFilter";
import { recordingsStore } from "$lib/recordings";
import { useTabTapScrollTop } from "$lib/tabTap";
import { useVimNav } from "$lib/vimNav";
import { startupMarkAfterPaint } from "$lib/startupMark";
export type RecordingsPageHandle = {};
export default function RecordingsPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<RecordingsPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let scrollEl = state<HTMLDivElement | undefined>();
    let selectedId = state<string | null>(null);
    reactiveEffect(() => {
      if (!liveRecordingStore.lastRecordingId) return;
      selectedId.value = liveRecordingStore.consumeLastRecordingId();
    });
    reactiveEffect(() => {
      const remap = outboxStore.lastRemap;
      if (remap && selectedId.value === remap.from) selectedId.value = remap.to;
    });
    let visibleRecordings = derived(() =>
      recordingsStore.active.filter((r) =>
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
        recordingsStore.active.find((r) => r.id === selectedId.value) ?? null,
    );
    let timeline = derived(() => buildTimeline(visibleRecordings.value));
    let scrubberSegments = derived(() =>
      buildScrubberSegments(visibleRecordings.value),
    );
    let orderedIds = derived(() => visibleRecordings.value.map((r) => r.id));
    reactiveEffect(() => {
      if (liveRecordingStore.isRecording) selectedId.value = null;
    });
    reactiveEffect(() => {
      detailPanelStore.set(
        !!selectedRecording.value ||
          liveRecordingStore.isRecording ||
          liveRecordingStore.savingRecording ||
          !!liveRecordingStore.failedRecording,
      );
    });
    reactiveEffect(() => () => detailPanelStore.set(false));
    const vim = useVimNav({
      orderedIds: () => orderedIds.value,
      getSelectedId: () => selectedId.value,
      setSelectedId: (id) => (selectedId.value = id),
    });
    useListBackHandler(() => selectedId.value, vim.closeDetail);
    useTabTapScrollTop("/", () => scrollEl.value);
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>
              {selectedRecording.value
                ? recordingDisplayTitle(selectedRecording.value)
                : "recoral"}
            </title>{" "}
          </>{" "}
          <div className={["flex h-full"].filter(Boolean).join(" ")}>
            {" "}
            <div
              className={[
                "relative h-full w-full md:transition-[width] md:duration-300 " +
                  textValue(
                    selectedRecording.value ||
                      liveRecordingStore.isRecording ||
                      liveRecordingStore.savingRecording ||
                      !!liveRecordingStore.failedRecording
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
                ref={__scope.ref(4415, (__el) => {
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
                  <div
                    className={[
                      "hidden flex-col items-center gap-3 pb-10 md:flex",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <button
                      aria-label={
                        liveRecordingStore.isRecording
                          ? "Stop recording"
                          : "Start recording"
                      }
                      className={[
                        "flex size-16 items-center justify-center rounded-full text-white shadow-sm transition\n\t\t\t\t\t\t" +
                          textValue(
                            liveRecordingStore.isRecording
                              ? "bg-accent-700"
                              : "bg-accent-500 hover:bg-accent-600",
                          ),
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      disabled={liveRecordingStore.starting}
                      aria-busy={liveRecordingStore.starting}
                      onClick={eventHandler((e) => {
                        if (liveRecordingStore.starting) return;
                        if (!liveRecordingStore.isRecording) rememberMorphOrigin(e.currentTarget);
                        liveRecordingStore.toggle();
                      })}
                    >
                      {" "}
                      {liveRecordingStore.isRecording ? (
                        <>
                          {" "}
                          <span
                            className={["size-4 rounded-sm bg-white"]
                              .filter(Boolean)
                              .join(" ")}
                          ></span>{" "}
                        </>
                      ) : (
                        <>
                          {" "}
                          <span
                            className={["size-6 rounded-full bg-white"]
                              .filter(Boolean)
                              .join(" ")}
                          ></span>{" "}
                        </>
                      )}{" "}
                    </button>{" "}
                    <div
                      className={[
                        "flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      {liveRecordingStore.isRecording ? (
                        <>
                          {" "}
                          <span
                            className={[
                              "size-1.5 animate-pulse rounded-full bg-accent-500",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          ></span>{" "}
                        </>
                      ) : null}{" "}
                      <span
                        className={["tabular-nums"].filter(Boolean).join(" ")}
                      >
                        {" "}
                        {liveRecordingStore.isRecording
                          ? formatDuration(liveRecordingStore.elapsedSeconds)
                          : "Tap to record"}{" "}
                      </span>{" "}
                    </div>{" "}
                  </div>{" "}
                  <p
                    className={["mb-3 text-xs font-medium text-gray-400"]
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
                        {recordingsStore.active.length}{" "}
                        {recordingsStore.active.length === 1
                          ? "recording"
                          : "recordings"}{" "}
                      </>
                    )}{" "}
                  </p>{" "}
                  {timeline.value.length === 0 ? (
                    <>
                      {" "}
                      <EmptyState
                        message={
                          recordingsStore.active.length > 0
                            ? "No recordings match your search"
                            : "No recordings yet"
                        }
                      />{" "}
                    </>
                  ) : (
                    <>
                      {" "}
                      <VirtualTimeline
                        timeline={timeline.value}
                        scrollEl={scrollEl.value}
                        ref={__scope.ref(6184, (__el) => {
                          vim.timelineRef = __el ?? undefined;
                          if (__el) startupMarkAfterPaint("list-painted");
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
            {liveRecordingStore.isRecording ||
            liveRecordingStore.savingRecording ||
            !!liveRecordingStore.failedRecording ? (
              <>
                {" "}
                <div
                  className={[
                    "animate-rise-in fixed inset-0 z-40 bg-white dark:bg-black md:static md:inset-auto md:z-auto md:min-w-0 md:flex-1 md:border-l md:border-gray-200 md:dark:border-white/10",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <LiveRecordingPanel
                    stream={liveRecordingStore.recordingStream}
                    amplitude={liveRecordingStore.nativeAmplitude}
                    elapsedSeconds={liveRecordingStore.elapsedSeconds}
                    saving={liveRecordingStore.savingRecording}
                    onStop={() => liveRecordingStore.stop()}
                  />{" "}
                </div>{" "}
              </>
            ) : (
              <>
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
                        ref={__scope.ref(7602, (__el) => {
                          vim.detailRef = __el ?? undefined;
                        })}
                      />{" "}
                    </div>{" "}
                  </>
                ) : null}
              </>
            )}{" "}
          </div>{" "}
          {!liveRecordingStore.isRecording &&
          !liveRecordingStore.savingRecording &&
          !liveRecordingStore.failedRecording &&
          !selectedRecording.value &&
          recordingsStore.active.length > 0 ? (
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
