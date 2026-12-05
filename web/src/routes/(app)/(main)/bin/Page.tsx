/* @refresh reset */
import React from "react";
import {
  state,
  derived,
  reactiveEffect,
  onMount,
  useComponent,
  eventHandler,
} from "$lib/reactivity";
import BinRecordingCard from "$lib/components/BinRecordingCard";
import BinTagGroupCard from "$lib/components/BinTagGroupCard";
import ConfirmDialog from "$lib/components/ConfirmDialog";
import EmptyState from "$lib/components/EmptyState";
import FloatingVolumeControl from "$lib/components/FloatingVolumeControl";
import { api } from "$lib/api";
import { pageSelectStore } from "$lib/pageSelect";
import { recordingsStore } from "$lib/recordings";
import { rangeBetween } from "$lib/selection";
import { groupTrashedTags, type TrashedTagGroup } from "$lib/tagPath";
import { tagsStore } from "$lib/tags";
import { onboarding } from "$lib/onboarding";
import { useVimScroll } from "$lib/vimScroll";
type BinItem =
  | {
      kind: "recording";
      trashedAt: string;
      recording: (typeof recordingsStore.trashed)[number];
    }
  | {
      kind: "tagGroup";
      trashedAt: string;
      group: TrashedTagGroup;
    };
export type BinPageHandle = {};
export default function BinPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<BinPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let scrollEl = state<HTMLDivElement | undefined>();
    useVimScroll({ scrollEl: () => scrollEl.value });
    let items = derived(() =>
      [
        ...recordingsStore.trashed.map(
          (recording) =>
            ({
              kind: "recording",
              trashedAt: recording.trashedAt!,
              recording,
            }) as BinItem,
        ),
        ...groupTrashedTags(tagsStore.trashed).map(
          (group) =>
            ({
              kind: "tagGroup",
              trashedAt: group.root.trashedAt!,
              group,
            }) as BinItem,
        ),
      ].sort((a, b) => b.trashedAt.localeCompare(a.trashedAt)),
    );
    function keyOf(item: BinItem) {
      return item.kind === "recording"
        ? `recording:${item.recording.id}`
        : `tagGroup:${item.group.root.id}`;
    }
    let orderedKeys = derived(() => items.value.map(keyOf));
    let selectedKeys = state<string[]>([]);
    let forcedActive = state(false);
    let anchorKey = state<string | null>(null);
    let active = derived(
      () => forcedActive.value || selectedKeys.value.length > 0,
    );
    function selectOnly(key: string) {
      selectedKeys.value = [key];
      anchorKey.value = key;
    }
    function toggle(key: string) {
      selectedKeys.value = selectedKeys.value.includes(key)
        ? selectedKeys.value.filter((k) => k !== key)
        : [...selectedKeys.value, key];
      anchorKey.value = key;
    }
    function onclickselect(key: string) {
      return (event: MouseEvent) => {
        if (event.shiftKey && anchorKey.value) {
          const merged = new Set(selectedKeys.value);
          for (const k of rangeBetween(orderedKeys.value, anchorKey.value, key))
            merged.add(k);
          selectedKeys.value = [...merged];
          return;
        }
        toggle(key);
      };
    }
    function clearSelection() {
      selectedKeys.value = [];
      forcedActive.value = false;
      anchorKey.value = null;
    }
    function bulkRestore() {
      const recordingIds: string[] = [];
      for (const item of items.value) {
        if (!selectedKeys.value.includes(keyOf(item))) continue;
        if (item.kind === "recording") recordingIds.push(item.recording.id);
        else tagsStore.restore(item.group.root.id);
      }
      recordingsStore.restoreMany(recordingIds);
      clearSelection();
    }
    function bulkDeleteForever() {
      const recordingIds: string[] = [];
      for (const item of items.value) {
        if (!selectedKeys.value.includes(keyOf(item))) continue;
        if (item.kind === "recording") recordingIds.push(item.recording.id);
        else tagsStore.deleteForever(item.group.root.id);
      }
      recordingsStore.deleteManyForever(recordingIds);
      confirmingBulkDelete.value = false;
      clearSelection();
    }
    let pendingDelete = state<{
      label: string;
      onconfirm: () => void;
    } | null>(null);
    let confirmingBulkDelete = state(false);
    let confirmingEmptyBin = state(false);
    async function emptyBin() {
      await recordingsStore.emptyLocalBin();
      // The server's empty-bin also clears binned tags; offline does it here.
      if (onboarding.isOffline)
        for (const tag of tagsStore.trashed) await tagsStore.deleteForever(tag.id);
      await api
        .fetch("/api/bin", { method: "DELETE", credentials: "include" })
        .catch(() => {});
      confirmingEmptyBin.value = false;
      clearSelection();
      await Promise.all([recordingsStore.load(), tagsStore.load()]);
    }
    onMount(() => {
      function onKeydown(e: KeyboardEvent) {
        if (e.key === "Escape" && active.value) clearSelection();
      }
      window.addEventListener("keydown", onKeydown);
      return () => window.removeEventListener("keydown", onKeydown);
    });
    reactiveEffect(() => {
      if (items.value.length > 0)
        pageSelectStore.register(() => (forcedActive.value = true));
      else pageSelectStore.clear();
      return () => pageSelectStore.clear();
    });
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>{"recoral - Bin"}</title>{" "}
          </>{" "}
          <div
            className={["h-full overflow-y-auto"].filter(Boolean).join(" ")}
            ref={__scope.ref(5084, (__el) => {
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
              {active.value ? (
                <>
                  {" "}
                  <div
                    className={["mb-6 flex items-center gap-3"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <button
                      aria-label={"Cancel selection"}
                      className={[
                        "flex size-8 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(clearSelection)}
                    >
                      {" "}
                      <svg
                        viewBox={"0 0 24 24"}
                        fill={"none"}
                        stroke={"currentColor"}
                        strokeWidth={"1.8"}
                        className={["size-4"].filter(Boolean).join(" ")}
                      >
                        {" "}
                        <path
                          strokeLinecap={"round"}
                          strokeLinejoin={"round"}
                          d={"M18 6 6 18M6 6l12 12"}
                        ></path>{" "}
                      </svg>{" "}
                    </button>{" "}
                    <span
                      className={[
                        "flex-1 text-sm font-medium text-gray-900 dark:text-gray-100",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      {selectedKeys.value.length}
                      {" selected "}
                    </span>{" "}
                    <button
                      className={[
                        "rounded-full px-3.5 py-1.5 text-sm text-gray-600 ring-1 ring-gray-200 transition hover:bg-gray-100 dark:text-gray-300 dark:ring-white/10 dark:hover:bg-white/5",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(bulkRestore)}
                    >
                      {" Restore "}
                    </button>{" "}
                    <button
                      className={[
                        "rounded-full px-3.5 py-1.5 text-sm font-medium text-red-600 ring-1 ring-red-200 transition hover:bg-red-50 dark:text-red-400 dark:ring-red-500/30 dark:hover:bg-red-500/10",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(
                        () => (confirmingBulkDelete.value = true),
                      )}
                    >
                      {" Delete "}
                    </button>{" "}
                  </div>{" "}
                </>
              ) : (
                <>
                  {" "}
                  <div
                    className={["mb-6 flex items-start justify-between gap-3"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <div>
                      {" "}
                      <h1
                        className={[
                          "mb-2 text-lg font-semibold text-gray-900 dark:text-gray-100",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {"Bin"}
                      </h1>{" "}
                      <p
                        className={["text-sm text-gray-500 dark:text-gray-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {"Items here are deleted for good after 30 days."}
                      </p>{" "}
                    </div>{" "}
                    {items.value.length > 0 ? (
                      <>
                        {" "}
                        <button
                          className={[
                            "shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium text-red-600 ring-1 ring-red-200 transition hover:bg-red-50 dark:text-red-400 dark:ring-red-500/30 dark:hover:bg-red-500/10",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          onClick={eventHandler(
                            () => (confirmingEmptyBin.value = true),
                          )}
                        >
                          {" Empty Bin "}
                        </button>{" "}
                      </>
                    ) : null}{" "}
                  </div>{" "}
                </>
              )}{" "}
              <ul className={["flex flex-col gap-3"].filter(Boolean).join(" ")}>
                {" "}
                {items.value.map((item, __index) => (
                  <React.Fragment key={keyOf(item)}>
                    {(() => {
                      const key = keyOf(item);
                      return (
                        <>
                          {" "}
                          <li
                            className={["card p-4"].filter(Boolean).join(" ")}
                          >
                            {" "}
                            {item.kind === "recording"
                              ? (() => {
                                  const recording = item.recording;
                                  return (
                                    <>
                                      {" "}
                                      <BinRecordingCard
                                        recording={recording}
                                        selectionActive={active.value}
                                        selected={selectedKeys.value.includes(
                                          key,
                                        )}
                                        onholdselect={() => selectOnly(key)}
                                        onclickselect={onclickselect(key)}
                                        onrestore={() =>
                                          recordingsStore.restore(recording.id)
                                        }
                                        ondelete={() =>
                                          (pendingDelete.value = {
                                            label:
                                              recording.title ||
                                              "this recording",
                                            onconfirm: () =>
                                              recordingsStore.deleteForever(
                                                recording.id,
                                              ),
                                          })
                                        }
                                      />{" "}
                                    </>
                                  );
                                })()
                              : (() => {
                                  const group = item.group;
                                  return (
                                    <>
                                      {" "}
                                      <BinTagGroupCard
                                        group={group}
                                        selectionActive={active.value}
                                        selected={selectedKeys.value.includes(
                                          key,
                                        )}
                                        onholdselect={() => selectOnly(key)}
                                        onclickselect={onclickselect(key)}
                                        onrestore={() =>
                                          tagsStore.restore(group.root.id)
                                        }
                                        ondelete={() =>
                                          (pendingDelete.value = {
                                            label: group.root.name,
                                            onconfirm: () =>
                                              tagsStore.deleteForever(
                                                group.root.id,
                                              ),
                                          })
                                        }
                                      />{" "}
                                    </>
                                  );
                                })()}{" "}
                          </li>{" "}
                        </>
                      );
                    })()}
                  </React.Fragment>
                ))}{" "}
              </ul>{" "}
            </div>{" "}
          </div>{" "}
          {recordingsStore.trashed.length > 0 ? (
            <>
              {" "}
              <FloatingVolumeControl />{" "}
            </>
          ) : null}{" "}
          {pendingDelete.value ? (
            <>
              {" "}
              <ConfirmDialog
                confirmLabel={"Delete"}
                danger={true}
                onconfirm={() => {
                  pendingDelete.value?.onconfirm();
                  pendingDelete.value = null;
                }}
                onclose={() => (pendingDelete.value = null)}
                message={() => (
                  <>
                    {" Permanently delete "}
                    <span
                      className={["font-semibold"].filter(Boolean).join(" ")}
                    >
                      {pendingDelete.value?.label}
                    </span>
                    {"? This can't be undone. "}
                  </>
                )}
              />{" "}
            </>
          ) : null}{" "}
          {confirmingBulkDelete.value ? (
            <>
              {" "}
              <ConfirmDialog
                confirmLabel={"Delete"}
                danger={true}
                onconfirm={bulkDeleteForever}
                onclose={() => (confirmingBulkDelete.value = false)}
                message={() => (
                  <>
                    {" Permanently delete "}
                    <span
                      className={["font-semibold"].filter(Boolean).join(" ")}
                    >
                      {selectedKeys.value.length}
                    </span>{" "}
                    {selectedKeys.value.length === 1 ? "item" : "items"}
                    {"? This can't be undone. "}
                  </>
                )}
              />{" "}
            </>
          ) : null}{" "}
          {confirmingEmptyBin.value ? (
            <>
              {" "}
              <ConfirmDialog
                confirmLabel={"Empty Bin"}
                danger={true}
                onconfirm={emptyBin}
                onclose={() => (confirmingEmptyBin.value = false)}
                message={() => (
                  <>
                    {" Permanently delete all "}
                    <span
                      className={["font-semibold"].filter(Boolean).join(" ")}
                    >
                      {items.value.length}
                    </span>{" "}
                    {items.value.length === 1 ? "item" : "items"}
                    {" in the bin? This can't be undone. "}
                  </>
                )}
              />{" "}
            </>
          ) : null}
        </>
      ),
      exposed: {},
    };
  });
}
