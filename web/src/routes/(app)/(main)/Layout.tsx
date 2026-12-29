/* @refresh reset */
import React from "react";
import { rememberMorphOrigin } from "$lib/motion";
import { keyboardStore } from "$lib/keyboard";
import {
  state,
  derived,
  reactiveEffect,
  onMount,
  prop,
  useComponent,
  eventHandler,
  WindowBinding,
  type Snippet,
  textValue,
  Input,
} from "$lib/reactivity";
import { page } from "$lib/router";
import AvatarMenu from "$lib/components/AvatarMenu";
import BottomNav from "$lib/components/BottomNav";
import BulkJobToast from "$lib/components/BulkJobToast";
import Toast from "$lib/components/Toast";
import ConfirmDialog from "$lib/components/ConfirmDialog";
import HeaderBrand from "$lib/components/HeaderBrand";
import SearchBar from "$lib/components/SearchBar";
import Sidebar from "$lib/components/Sidebar";
import StatusBarSpacer from "$lib/components/StatusBarSpacer";
import TagChips from "$lib/components/TagChips";
import ThemeToggle from "$lib/components/ThemeToggle";
import VimEscapeHandler from "$lib/components/VimEscapeHandler";
import VimSearchHandler from "$lib/components/VimSearchHandler";
import { bulkJobStore } from "$lib/bulkJob";
import { detailPanelStore } from "$lib/detailPanel";
import { liveRecordingStore } from "$lib/liveRecording";
import { navIcons } from "$lib/navIcons";
import { pageSelectStore } from "$lib/pageSelect";
import { isNativePlatform } from "$lib/platform";
import { recordingsStore } from "$lib/recordings";
import { selectionStore } from "$lib/selection";
import { tagsStore } from "$lib/tags";
import "./Layout.css";

type Props = { children: Snippet };
export type MainLayoutHandle = {};
export default function MainLayout(
  __incoming: Props & {
    ref?: React.Ref<MainLayoutHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let children = prop<Snippet>(__props, "children", undefined, false);
    const nativePlatform = isNativePlatform();
    let fileInput = state<HTMLInputElement | undefined>();
    let dragging = state(false);
    let dragDepth = 0;
    let selectionTagPickerOpen = state(false);
    let confirmingBulkDelete = state(false);
    let refreshing = state(false);
    let windowWidth = state(0);
    const SIDEBAR_COLLAPSE_WIDTH = 1100;
    let sidebarCollapsed = derived(
      () =>
        detailPanelStore.open &&
        windowWidth.value > 0 &&
        windowWidth.value < SIDEBAR_COLLAPSE_WIDTH,
    );
    async function refresh() {
      if (refreshing.value) return;
      refreshing.value = true;
      try {
        await recordingsStore.load();
      } finally {
        refreshing.value = false;
      }
    }
    function bulkAddTag(tagId: string) {
      recordingsStore.addTagToMany(selectionStore.selectedIds, tagId);
      selectionTagPickerOpen.value = false;
      selectionStore.clear();
    }
    function bulkFavorite() {
      recordingsStore.favoriteMany(selectionStore.selectedIds);
      selectionStore.clear();
    }
    function bulkArchive() {
      recordingsStore.archiveMany(selectionStore.selectedIds);
      selectionStore.clear();
    }
    function confirmBulkDelete() {
      recordingsStore.trashMany(selectionStore.selectedIds);
      confirmingBulkDelete.value = false;
      selectionStore.clear();
    }
    function onFilesSelected(event: Event) {
      const files = (event.target as HTMLInputElement).files;
      if (files) recordingsStore.importFiles(files);
      (event.target as HTMLInputElement).value = "";
    }
    onMount(() => {
      function isFileDrag(e: DragEvent) {
        return Array.from(e.dataTransfer?.types ?? []).includes("Files");
      }
      function onDragEnter(e: DragEvent) {
        if (!isFileDrag(e)) return;
        dragDepth++;
        dragging.value = true;
      }
      function onDragOver(e: DragEvent) {
        if (isFileDrag(e)) e.preventDefault();
      }
      function onDragLeave() {
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) dragging.value = false;
      }
      function onDrop(e: DragEvent) {
        e.preventDefault();
        dragDepth = 0;
        dragging.value = false;
        if (e.dataTransfer?.files.length)
          recordingsStore.importFiles(e.dataTransfer.files);
      }
      window.addEventListener("dragenter", onDragEnter);
      window.addEventListener("dragover", onDragOver);
      window.addEventListener("dragleave", onDragLeave);
      window.addEventListener("drop", onDrop);
      return () => {
        window.removeEventListener("dragenter", onDragEnter);
        window.removeEventListener("dragover", onDragOver);
        window.removeEventListener("dragleave", onDragLeave);
        window.removeEventListener("drop", onDrop);
      };
    });
    reactiveEffect(() => {
      if (!recordingsStore.importError) return;
      const timeout = setTimeout(
        () => recordingsStore.dismissImportError(),
        4000,
      );
      return () => clearTimeout(timeout);
    });
    onMount(() => {
      function onKeydown(e: KeyboardEvent) {
        if (e.key === "Shift") selectionStore.setShiftHeld(true);
        else if (e.key === "Escape" && selectionStore.active)
          selectionStore.clear();
      }
      function onKeyup(e: KeyboardEvent) {
        if (e.key === "Shift") selectionStore.setShiftHeld(false);
      }
      // Losing focus (alt-tab, devtools, etc.) while physically still holding
      // shift would otherwise leave shiftHeld stuck true with no keyup to
      // clear it once focus returns.
      function onBlur() {
        selectionStore.setShiftHeld(false);
      }
      window.addEventListener("keydown", onKeydown);
      window.addEventListener("keyup", onKeyup);
      window.addEventListener("blur", onBlur);
      return () => {
        window.removeEventListener("keydown", onKeydown);
        window.removeEventListener("keyup", onKeyup);
        window.removeEventListener("blur", onBlur);
      };
    });
    return {
      render: () => (
        <>
          {" "}
          <div
            className={[
              "flex h-dvh flex-col overflow-hidden bg-white dark:bg-black",
              "rc-pmwvow",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <StatusBarSpacer />{" "}
            <header
              className={[
                "relative flex h-16 shrink-0 items-center gap-1 border-b border-gray-200 px-6 transition-colors dark:border-white/10\n\t\t\t" +
                  textValue(
                    selectionStore.active
                      ? "bg-accent-50/70 dark:bg-accent-500/10"
                      : "",
                  ),
                "rc-pmwvow",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              {selectionStore.active ? (
                <>
                  {" "}
                  <button
                    aria-label={"Cancel selection"}
                    className={[
                      "flex size-8 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-black/5 dark:text-gray-400 dark:hover:bg-white/10",
                      "rc-pmwvow",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(() => selectionStore.clear())}
                  >
                    {" "}
                    <svg
                      viewBox={"0 0 24 24"}
                      fill={"none"}
                      stroke={"currentColor"}
                      strokeWidth={"1.8"}
                      className={["size-4", "rc-pmwvow"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <path
                        strokeLinecap={"round"}
                        strokeLinejoin={"round"}
                        d={"M18 6 6 18M6 6l12 12"}
                        className={["rc-pmwvow"].filter(Boolean).join(" ")}
                      ></path>{" "}
                    </svg>{" "}
                  </button>{" "}
                  <span
                    className={[
                      "flex-1 pl-1 text-sm font-medium text-gray-900 dark:text-gray-100",
                      "rc-pmwvow",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    {selectionStore.count}
                    {" selected "}
                  </span>{" "}
                  <button
                    aria-label={"Favourite selected"}
                    title={"Favourite selected"}
                    className={[
                      "flex size-8 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-black/5 dark:text-gray-400 dark:hover:bg-white/10",
                      "rc-pmwvow",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(bulkFavorite)}
                  >
                    {" "}
                    <svg
                      viewBox={"0 0 24 24"}
                      fill={"none"}
                      stroke={"currentColor"}
                      strokeWidth={"1.8"}
                      className={["size-4", "rc-pmwvow"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <path
                        strokeLinecap={"round"}
                        strokeLinejoin={"round"}
                        d={navIcons.favourites.path}
                        className={["rc-pmwvow"].filter(Boolean).join(" ")}
                      ></path>{" "}
                    </svg>{" "}
                  </button>{" "}
                  <button
                    aria-label={"Archive selected"}
                    title={"Archive selected"}
                    className={[
                      "flex size-8 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-black/5 dark:text-gray-400 dark:hover:bg-white/10",
                      "rc-pmwvow",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(bulkArchive)}
                  >
                    {" "}
                    <svg
                      viewBox={"0 0 24 24"}
                      fill={"none"}
                      stroke={"currentColor"}
                      strokeWidth={"1.8"}
                      className={["size-4", "rc-pmwvow"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <path
                        strokeLinecap={"round"}
                        strokeLinejoin={"round"}
                        d={navIcons.archive.path}
                        className={["rc-pmwvow"].filter(Boolean).join(" ")}
                      ></path>{" "}
                    </svg>{" "}
                  </button>{" "}
                  {tagsStore.list.length > 0 ? (
                    <>
                      {" "}
                      <div
                        className={["relative", "rc-pmwvow"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <button
                          aria-label={"Add tag to selected"}
                          title={"Add tag to selected"}
                          className={[
                            "flex size-8 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-black/5 dark:text-gray-400 dark:hover:bg-white/10",
                            "rc-pmwvow",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          onClick={eventHandler(
                            () =>
                              (selectionTagPickerOpen.value =
                                !selectionTagPickerOpen.value),
                          )}
                        >
                          {" "}
                          <svg
                            viewBox={"0 0 24 24"}
                            fill={"none"}
                            stroke={"currentColor"}
                            strokeWidth={"1.8"}
                            className={["size-4", "rc-pmwvow"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <path
                              strokeLinecap={"round"}
                              strokeLinejoin={"round"}
                              d={navIcons.tags.path}
                              className={["rc-pmwvow"]
                                .filter(Boolean)
                                .join(" ")}
                            ></path>{" "}
                          </svg>{" "}
                        </button>{" "}
                        {selectionTagPickerOpen.value ? (
                          <>
                            {" "}
                            <button
                              aria-label={"Close tag picker"}
                              className={[
                                "fixed inset-0 z-10 cursor-default",
                                "rc-pmwvow",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              onClick={eventHandler(
                                () => (selectionTagPickerOpen.value = false),
                              )}
                            ></button>{" "}
                            <div
                              className={[
                                "card accent-scrollbar absolute top-full right-0 z-20 mt-1 max-h-64 w-56 overflow-y-auto p-3",
                                "rc-pmwvow",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {" "}
                              <TagChips
                                tags={tagsStore.list}
                                allTags={tagsStore.list}
                                selected={[]}
                                ontoggle={bulkAddTag}
                              />{" "}
                            </div>{" "}
                          </>
                        ) : null}{" "}
                      </div>{" "}
                    </>
                  ) : null}{" "}
                  <button
                    aria-label={"Delete selected"}
                    title={"Delete selected"}
                    className={[
                      "flex size-8 shrink-0 items-center justify-center rounded-full text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10",
                      "rc-pmwvow",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(
                      () => (confirmingBulkDelete.value = true),
                    )}
                  >
                    {" "}
                    <svg
                      viewBox={"0 0 24 24"}
                      fill={"none"}
                      stroke={"currentColor"}
                      strokeWidth={"1.8"}
                      className={["size-4", "rc-pmwvow"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <path
                        strokeLinecap={"round"}
                        strokeLinejoin={"round"}
                        d={navIcons.bin.path}
                        className={["rc-pmwvow"].filter(Boolean).join(" ")}
                      ></path>{" "}
                    </svg>{" "}
                  </button>{" "}
                </>
              ) : (
                <>
                  {" "}
                  <HeaderBrand />{" "}
                  {/*  Absolutely positioned (not a flex-1 middle child) so it centers on
                                     the actual screen/header width, not just the leftover space between
                                     the brand/select/import clusters, which shifts around as those
                                     change width (e.g. Select appearing/disappearing per-route).
                                     Centered via inset-0 + flex, deliberately not a top-1/2/
                                     -translate-y-1/2 transform: a `transform` on an ancestor traps any
                                     position:fixed descendant (FilterPanel's Dialog popover) into this
                                     box as its containing block instead of the viewport, which is
                                     exactly what broke that popover's centering, stacking, and
                                     click-outside-to-close all at once.  */}{" "}
                  <div
                    className={[
                      "pointer-events-none absolute inset-0 hidden items-center justify-center md:flex",
                      "rc-pmwvow",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <SearchBar
                      class={
                        "pointer-events-auto w-full max-w-md bg-[#e5e7eb] dark:bg-white/5"
                      }
                    />{" "}
                  </div>{" "}
                  <div
                    className={["ml-auto flex items-center gap-2", "rc-pmwvow"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    {page.url.pathname === "/" ||
                    page.url.pathname === "/favourites" ||
                    page.url.pathname === "/archive" ||
                    pageSelectStore.onStartSelecting ? (
                      <>
                        {" "}
                        <button
                          className={[
                            "group hidden items-center overflow-hidden rounded-full px-2.5 py-1.5 text-sm text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5 md:flex",
                            "rc-pmwvow",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          onClick={eventHandler(() =>
                            pageSelectStore.onStartSelecting
                              ? pageSelectStore.onStartSelecting()
                              : selectionStore.startSelecting(),
                          )}
                        >
                          {" "}
                          <svg
                            viewBox={"0 0 24 24"}
                            fill={"none"}
                            stroke={"currentColor"}
                            strokeWidth={"1.8"}
                            className={["size-4 shrink-0", "rc-pmwvow"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <circle
                              cx={"12"}
                              cy={"12"}
                              r={"9"}
                              className={["rc-pmwvow"]
                                .filter(Boolean)
                                .join(" ")}
                            ></circle>{" "}
                            <path
                              strokeLinecap={"round"}
                              strokeLinejoin={"round"}
                              d={"m8 12.5 2.5 2.5L16 9.5"}
                              className={["rc-pmwvow"]
                                .filter(Boolean)
                                .join(" ")}
                            ></path>{" "}
                          </svg>{" "}
                          <span
                            className={[
                              "max-w-0 overflow-hidden opacity-0 transition-all duration-300 ease-out whitespace-nowrap group-hover:ml-1.5 group-hover:max-w-[5rem] group-hover:opacity-100 group-focus-visible:ml-1.5 group-focus-visible:max-w-[5rem] group-focus-visible:opacity-100",
                              "rc-pmwvow",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" Select "}
                          </span>{" "}
                        </button>{" "}
                      </>
                    ) : null}{" "}
                    {bulkJobStore.active ? (
                      <>
                        {" "}
                        {/*  Mobile only: takes the Import button's exact slot while a huge
                                                 bulk operation (multi-select trash/tag/etc, see
                                                 bulkJob.ts) is running, there's no room for both an
                                                 import affordance and a progress readout in this tight a
                                                 toolbar. Desktop gets the full per-job breakdown instead
                                                 (BulkJobToast's floating corner cards), it has the
                                                 room, so the Import button there is untouched.  */}{" "}
                        <div
                          className={[
                            "flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-sm text-gray-600 dark:text-gray-300 md:hidden",
                            "rc-pmwvow",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <svg
                            viewBox={"0 0 24 24"}
                            fill={"none"}
                            className={[
                              "size-4 shrink-0 animate-spin text-accent-500",
                              "rc-pmwvow",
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
                              className={["rc-pmwvow"]
                                .filter(Boolean)
                                .join(" ")}
                            ></circle>{" "}
                            <path
                              d={"M21 12a9 9 0 0 0-9-9"}
                              stroke={"currentColor"}
                              strokeWidth={"3"}
                              strokeLinecap={"round"}
                              className={["rc-pmwvow"]
                                .filter(Boolean)
                                .join(" ")}
                            ></path>{" "}
                          </svg>{" "}
                          <span
                            className={["tabular-nums", "rc-pmwvow"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {bulkJobStore.combinedProgress.processed}
                            {"/"}
                            {bulkJobStore.combinedProgress.total}
                          </span>{" "}
                        </div>{" "}
                      </>
                    ) : null}{" "}
                    <button
                      className={[
                        "group flex items-center overflow-hidden rounded-full px-2.5 py-1.5 text-sm text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5\n\t\t\t\t\t\t" +
                          textValue(
                            bulkJobStore.active ? "hidden md:flex" : "",
                          ),
                        "rc-pmwvow",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(() => fileInput.value?.click())}
                    >
                      {" "}
                      <svg
                        viewBox={"0 0 24 24"}
                        fill={"none"}
                        stroke={"currentColor"}
                        strokeWidth={"1.8"}
                        className={["size-4 shrink-0", "rc-pmwvow"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <path
                          strokeLinecap={"round"}
                          strokeLinejoin={"round"}
                          d={
                            "M12 16V4m0 0 4 4m-4-4-4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"
                          }
                          className={["rc-pmwvow"].filter(Boolean).join(" ")}
                        ></path>{" "}
                      </svg>{" "}
                      <span
                        className={[
                          "ml-1.5 max-w-[5rem] overflow-hidden opacity-100 transition-all duration-300 ease-out whitespace-nowrap md:ml-0 md:max-w-0 md:opacity-0 md:group-hover:ml-1.5 md:group-hover:max-w-[5rem] md:group-hover:opacity-100 md:group-focus-visible:ml-1.5 md:group-focus-visible:max-w-[5rem] md:group-focus-visible:opacity-100",
                          "rc-pmwvow",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" Import "}
                      </span>{" "}
                    </button>{" "}
                    <button
                      className={[
                        "group hidden items-center overflow-hidden rounded-full px-2.5 py-1.5 text-sm text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5 md:flex",
                        "rc-pmwvow",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(refresh)}
                    >
                      {" "}
                      <svg
                        viewBox={"0 0 24 24"}
                        fill={"none"}
                        stroke={"currentColor"}
                        strokeWidth={"1.8"}
                        className={[
                          "size-4 shrink-0 " +
                            textValue(refreshing.value ? "animate-spin" : ""),
                          "rc-pmwvow",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <path
                          strokeLinecap={"round"}
                          strokeLinejoin={"round"}
                          d={
                            "M4 4v5h5M20 20v-5h-5M4.5 9a8 8 0 0 1 14.5-3M19.5 15a8 8 0 0 1-14.5 3"
                          }
                          className={["rc-pmwvow"].filter(Boolean).join(" ")}
                        ></path>{" "}
                      </svg>{" "}
                      <span
                        className={[
                          "max-w-0 overflow-hidden opacity-0 transition-all duration-300 ease-out whitespace-nowrap group-hover:ml-1.5 group-hover:max-w-[5rem] group-hover:opacity-100 group-focus-visible:ml-1.5 group-focus-visible:max-w-[5rem] group-focus-visible:opacity-100",
                          "rc-pmwvow",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" Refresh "}
                      </span>{" "}
                    </button>{" "}
                  </div>{" "}
                  <Input
                    type={"file"}
                    accept={"audio/*"}
                    multiple={true}
                    className={["hidden", "rc-pmwvow"]
                      .filter(Boolean)
                      .join(" ")}
                    ref={__scope.ref(14066, (__el) => {
                      fileInput.value = __el ?? undefined;
                    })}
                    onNativeChange={eventHandler(onFilesSelected)}
                  />{" "}
                  <div
                    className={[
                      "hidden items-center gap-3 md:flex",
                      "rc-pmwvow",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <ThemeToggle /> <AvatarMenu />{" "}
                  </div>{" "}
                </>
              )}{" "}
            </header>{" "}
            <div
              className={["flex min-h-0 flex-1", "rc-pmwvow"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <Sidebar collapsed={sidebarCollapsed.value} />{" "}
              <main
                className={["min-h-0 flex-1 overflow-hidden", "rc-pmwvow"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <div key={page.url.pathname} className="h-full animate-fade-in">
                  {children.value()}
                </div>{" "}
              </main>{" "}
            </div>{" "}
          </div>{" "}
          <WindowBinding
            innerWidthChange={(__value) => {
              windowWidth.value = __value;
            }}
          />{" "}
          {confirmingBulkDelete.value ? (
            <>
              {" "}
              <ConfirmDialog
                confirmLabel={"Delete"}
                danger={true}
                onconfirm={confirmBulkDelete}
                onclose={() => (confirmingBulkDelete.value = false)}
                message={() => (
                  <>
                    {" Delete "}
                    <span
                      className={["font-semibold", "rc-pmwvow"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {selectionStore.count}
                    </span>{" "}
                    {selectionStore.count === 1 ? "recording" : "recordings"}
                    {"? "}
                  </>
                )}
              />{" "}
            </>
          ) : null}{" "}
          {page.url.pathname === "/" ||
          page.url.pathname === "/favourites" ||
          page.url.pathname === "/archive" ? (
            <>
              {" "}
              <div
                className={[
                  "fixed inset-x-0 z-20 flex items-center gap-2 px-4 transition-[bottom] duration-200 md:hidden",
                  // Above the navbar normally; right above the keyboard
                  // while typing, since the navbar hides then.
                  keyboardStore.open
                    ? "bottom-2"
                    : "bottom-[calc(5rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom)))]",
                  "rc-pmwvow",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <SearchBar
                  class={
                    "min-w-0 flex-1 border border-gray-200/70 shadow-sm dark:border-white/10\n\t\t\t\t" +
                    textValue(
                      nativePlatform
                        ? "bg-white dark:bg-black"
                        : "bg-white/70 backdrop-blur-lg dark:bg-black/60",
                    )
                  }
                />{" "}
                {page.url.pathname === "/" ? (
                  <>
                    {" "}
                    <button
                      aria-label={
                        liveRecordingStore.isRecording
                          ? "Stop recording"
                          : "Start recording"
                      }
                      className={[
                        "flex size-12 shrink-0 items-center justify-center rounded-full text-white shadow-sm transition\n\t\t\t\t\t" +
                          textValue(
                            liveRecordingStore.isRecording
                              ? "bg-accent-700"
                              : "bg-accent-500 hover:bg-accent-600",
                          ),
                        "rc-pmwvow",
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
                            className={[
                              "size-3.5 rounded-sm bg-white",
                              "rc-pmwvow",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          ></span>{" "}
                        </>
                      ) : (
                        <>
                          {" "}
                          <span
                            className={[
                              "size-5 rounded-full bg-white",
                              "rc-pmwvow",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          ></span>{" "}
                        </>
                      )}{" "}
                    </button>{" "}
                  </>
                ) : null}{" "}
              </div>{" "}
            </>
          ) : null}{" "}
          <BottomNav /> <VimEscapeHandler /> <VimSearchHandler />{" "}
          <BulkJobToast /> <Toast />{" "}
          {liveRecordingStore.startError ? (
            <div
              role="alert"
              className="fixed top-4 left-1/2 z-50 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2"
            >
              <div className="flex items-start gap-2 rounded-2xl bg-red-600 py-2.5 pr-3 pl-4 text-sm text-white shadow-lg">
                <span className="min-w-0 flex-1">{liveRecordingStore.startError}</span>
                <button
                  aria-label={"Dismiss"}
                  className="flex size-5 shrink-0 items-center justify-center rounded-full transition hover:bg-white/20"
                  onClick={eventHandler(() => liveRecordingStore.dismissStartError())}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    className="size-3"
                  >
                    <path strokeLinecap="round" d="M5 5l14 14M19 5 5 19" />
                  </svg>
                </button>
              </div>
            </div>
          ) : null}
          {recordingsStore.importError ? (
            <>
              {" "}
              <div
                className={[
                  "fixed top-4 left-1/2 z-50 -translate-x-1/2",
                  "rc-pmwvow",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <div
                  className={[
                    "flex items-center gap-2 rounded-full bg-red-600 py-2 pr-3 pl-4 text-sm text-white shadow-lg",
                    "rc-pmwvow",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <span className={["rc-pmwvow"].filter(Boolean).join(" ")}>
                    {recordingsStore.importError}
                  </span>{" "}
                  <button
                    aria-label={"Dismiss"}
                    className={[
                      "flex size-5 items-center justify-center rounded-full transition hover:bg-white/20",
                      "rc-pmwvow",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(() =>
                      recordingsStore.dismissImportError(),
                    )}
                  >
                    {" "}
                    <svg
                      viewBox={"0 0 24 24"}
                      fill={"none"}
                      stroke={"currentColor"}
                      strokeWidth={"2.5"}
                      className={["size-3", "rc-pmwvow"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <path
                        strokeLinecap={"round"}
                        d={"M5 5l14 14M19 5 5 19"}
                        className={["rc-pmwvow"].filter(Boolean).join(" ")}
                      ></path>{" "}
                    </svg>{" "}
                  </button>{" "}
                </div>{" "}
              </div>{" "}
            </>
          ) : null}{" "}
          {dragging.value ? (
            <>
              {" "}
              <div
                className={[
                  "fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-white/40 backdrop-blur-md dark:bg-black/25",
                  "rc-pmwvow",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <svg
                  viewBox={"0 0 24 24"}
                  fill={"none"}
                  stroke={"currentColor"}
                  strokeWidth={"1.3"}
                  className={[
                    "size-16 text-gray-900 dark:text-white",
                    "rc-pmwvow",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <path
                    strokeLinecap={"round"}
                    strokeLinejoin={"round"}
                    d={
                      "M12 16V4m0 0 4 4m-4-4-4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"
                    }
                    className={["rc-pmwvow"].filter(Boolean).join(" ")}
                  ></path>{" "}
                </svg>{" "}
                <p
                  className={[
                    "text-3xl font-semibold text-gray-900 dark:text-white",
                    "rc-pmwvow",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {"Drop your file to import it"}
                </p>{" "}
              </div>{" "}
              <div
                className={[
                  "drop-ring drop-ring-back pointer-events-none fixed inset-0 z-50",
                  "rc-pmwvow",
                ]
                  .filter(Boolean)
                  .join(" ")}
              ></div>{" "}
              <div
                className={[
                  "drop-ring drop-ring-front pointer-events-none fixed inset-0 z-50",
                  "rc-pmwvow",
                ]
                  .filter(Boolean)
                  .join(" ")}
              ></div>{" "}
            </>
          ) : null}{" "}
        </>
      ),
      exposed: {},
    };
  });
}
