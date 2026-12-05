/* @refresh reset */
import React from "react";
import {
  state,
  prop,
  useComponent,
  eventHandler,
  Input,
} from "$lib/reactivity";
import { collectTagIds, tagBreadcrumb, type TagNode } from "$lib/tagPath";
import { recordingsStore } from "$lib/recordings";
import { tagsStore } from "$lib/tags";
import ColorPicker from "./ColorPicker";
import Dialog from "./Dialog";
import TagChip from "./TagChip";
interface Props {
  node: TagNode;
}
export type TagCardHandle = {};
export default function TagCard(
  __incoming: Props & {
    ref?: React.Ref<TagCardHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let pendingTrash = state<{
      id: string;
      label: string;
    } | null>(null);
    function countLabel(node: TagNode) {
      const count = recordingsStore.taggedCount(collectTagIds(node));
      return `${count} recording${count === 1 ? "" : "s"}`;
    }
    let node = prop<Props["node"]>(__props, "node", undefined, false);
    let editingHeader = state(false);
    let headerName = state("");
    let headerHue = state(26);
    let headerError = state("");
    function startHeaderEdit() {
      if (!node.value.tag) return;
      headerName.value = node.value.tag.name;
      headerHue.value = node.value.tag.hue;
      headerError.value = "";
      editingHeader.value = true;
    }
    async function saveHeaderEdit() {
      if (!node.value.tag) return;
      headerError.value = "";
      try {
        await tagsStore.update(node.value.tag.id, {
          name: headerName.value,
          hue: headerHue.value,
        });
        editingHeader.value = false;
      } catch (err) {
        headerError.value = (err as Error).message;
      }
    }
    let addingSubtag = state(false);
    let subtagName = state("");
    let subtagHue = state(26);
    let subtagError = state("");
    function startAddSubtag() {
      subtagName.value = "";
      subtagHue.value = 26;
      subtagError.value = "";
      addingSubtag.value = true;
    }
    async function saveSubtag(event: SubmitEvent) {
      event.preventDefault();
      subtagError.value = "";
      const leaf = subtagName.value.trim();
      if (!leaf) return;
      try {
        await tagsStore.create(`${node.value.path}/${leaf}`, subtagHue.value);
        addingSubtag.value = false;
      } catch (err) {
        subtagError.value = (err as Error).message;
      }
    }
    let editingSubtagPath = state<string | null>(null);
    let subtagEditName = state("");
    let subtagEditHue = state(26);
    let subtagEditError = state("");
    function startEditSubtag(child: TagNode) {
      if (!child.tag) return;
      editingSubtagPath.value = child.path;
      subtagEditName.value = child.tag.name;
      subtagEditHue.value = child.tag.hue;
      subtagEditError.value = "";
    }
    async function saveSubtagEdit(child: TagNode) {
      if (!child.tag) return;
      subtagEditError.value = "";
      try {
        await tagsStore.update(child.tag.id, {
          name: subtagEditName.value,
          hue: subtagEditHue.value,
        });
        editingSubtagPath.value = null;
      } catch (err) {
        subtagEditError.value = (err as Error).message;
      }
    }
    return {
      render: () => (
        <>
          {" "}
          <div className={["card p-4"].filter(Boolean).join(" ")}>
            {" "}
            <div
              className={["flex items-center justify-between gap-3"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              {node.value.tag ? (
                (() => {
                  const tag = node.value.tag;
                  return (
                    <>
                      {" "}
                      <div
                        className={["relative inline-block min-w-0"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <TagChip
                          tag={tag}
                          label={node.value.label}
                          onclick={startHeaderEdit}
                        />{" "}
                        {editingHeader.value ? (
                          <>
                            {" "}
                            <button
                              aria-label={"Close edit"}
                              className={["fixed inset-0 z-10 cursor-default"]
                                .filter(Boolean)
                                .join(" ")}
                              onClick={eventHandler(
                                () => (editingHeader.value = false),
                              )}
                            ></button>{" "}
                            <div
                              className={[
                                "origin-top-left animate-pop-in card absolute top-full left-0 z-20 mt-2 w-64 p-4",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {" "}
                              <label
                                className={["mb-3 flex flex-col gap-1.5"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {" "}
                                <span
                                  className={["form-label"]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {"Name"}
                                </span>{" "}
                                <Input
                                  value={headerName.value}
                                  className={["form-input"]
                                    .filter(Boolean)
                                    .join(" ")}
                                  onChange={eventHandler((event: any) => {
                                    headerName.value =
                                      event.currentTarget.value;
                                  })}
                                />{" "}
                              </label>{" "}
                              <div
                                className={["mb-3 flex flex-col gap-1.5"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {" "}
                                <span
                                  className={["form-label"]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {"Color"}
                                </span>{" "}
                                <ColorPicker
                                  value={headerHue.value}
                                  onselect={(h) => (headerHue.value = h)}
                                />{" "}
                              </div>{" "}
                              {headerError.value ? (
                                <>
                                  {" "}
                                  <p
                                    className={[
                                      "mb-2 text-sm text-red-600 dark:text-red-400",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {headerError.value}
                                  </p>{" "}
                                </>
                              ) : null}{" "}
                              <button
                                className={[
                                  "w-full rounded-full bg-accent-500 py-2 text-sm font-semibold text-white transition hover:bg-accent-600",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                                onClick={eventHandler(saveHeaderEdit)}
                              >
                                {" Save "}
                              </button>{" "}
                            </div>{" "}
                          </>
                        ) : null}{" "}
                      </div>{" "}
                      <div
                        className={["flex shrink-0 items-center gap-2"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <span
                          className={["text-xs text-gray-400"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {countLabel(node.value)}
                        </span>{" "}
                        <button
                          aria-label={`Move ${node.value.label} to bin`}
                          title={"Move to bin"}
                          className={[
                            "flex size-8 shrink-0 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-red-500 dark:hover:bg-white/10",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          onClick={eventHandler(
                            () =>
                              (pendingTrash.value = {
                                id: tag.id,
                                label: tagBreadcrumb(tag.name),
                              }),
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
                              strokeLinejoin={"round"}
                              d={
                                "M4 7h16M9 7V4h6v3m-8 0 .8 12.4a2 2 0 0 0 2 1.6h4.4a2 2 0 0 0 2-1.6L18 7"
                              }
                            ></path>{" "}
                          </svg>{" "}
                        </button>{" "}
                      </div>{" "}
                    </>
                  );
                })()
              ) : (
                <>
                  {" "}
                  <span
                    className={[
                      "py-1 text-sm font-semibold text-gray-400 dark:text-gray-500",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {node.value.label}
                  </span>{" "}
                </>
              )}{" "}
            </div>{" "}
            <div
              className={[
                "mt-4 border-t border-gray-200 pt-3 dark:border-white/10",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <p
                className={[
                  "mb-2 text-xs font-medium tracking-wide text-gray-400 uppercase",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {"Subtags"}
              </p>{" "}
              <div
                className={["flex flex-wrap items-center gap-1.5"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                {node.value.children.map((child, __index) => (
                  <React.Fragment key={child.path}>
                    {
                      <>
                        {" "}
                        {child.tag
                          ? (() => {
                              const childTag = child.tag;
                              return (
                                <>
                                  {" "}
                                  <div
                                    className={["relative inline-block"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {" "}
                                    <TagChip
                                      tag={childTag}
                                      label={child.label}
                                      parentHue={node.value.tag?.hue ?? null}
                                      onclick={() => startEditSubtag(child)}
                                      ondelete={() =>
                                        (pendingTrash.value = {
                                          id: childTag.id,
                                          label: tagBreadcrumb(childTag.name),
                                        })
                                      }
                                    />{" "}
                                    {editingSubtagPath.value === child.path ? (
                                      <>
                                        {" "}
                                        <button
                                          aria-label={"Close edit"}
                                          className={[
                                            "fixed inset-0 z-10 cursor-default",
                                          ]
                                            .filter(Boolean)
                                            .join(" ")}
                                          onClick={eventHandler(
                                            () =>
                                              (editingSubtagPath.value = null),
                                          )}
                                        ></button>{" "}
                                        <div
                                          className={[
                                            "origin-top-left animate-pop-in card absolute top-full left-0 z-20 mt-2 w-64 p-4",
                                          ]
                                            .filter(Boolean)
                                            .join(" ")}
                                        >
                                          {" "}
                                          <label
                                            className={[
                                              "mb-3 flex flex-col gap-1.5",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            {" "}
                                            <span
                                              className={["form-label"]
                                                .filter(Boolean)
                                                .join(" ")}
                                            >
                                              {"Name"}
                                            </span>{" "}
                                            <Input
                                              value={subtagEditName.value}
                                              className={["form-input"]
                                                .filter(Boolean)
                                                .join(" ")}
                                              onChange={eventHandler(
                                                (event: any) => {
                                                  subtagEditName.value =
                                                    event.currentTarget.value;
                                                },
                                              )}
                                            />{" "}
                                          </label>{" "}
                                          <div
                                            className={[
                                              "mb-3 flex flex-col gap-1.5",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            {" "}
                                            <span
                                              className={["form-label"]
                                                .filter(Boolean)
                                                .join(" ")}
                                            >
                                              {"Color"}
                                            </span>{" "}
                                            <ColorPicker
                                              value={subtagEditHue.value}
                                              onselect={(h) =>
                                                (subtagEditHue.value = h)
                                              }
                                            />{" "}
                                          </div>{" "}
                                          {subtagEditError.value ? (
                                            <>
                                              {" "}
                                              <p
                                                className={[
                                                  "mb-2 text-sm text-red-600 dark:text-red-400",
                                                ]
                                                  .filter(Boolean)
                                                  .join(" ")}
                                              >
                                                {subtagEditError.value}
                                              </p>{" "}
                                            </>
                                          ) : null}{" "}
                                          <button
                                            className={[
                                              "w-full rounded-full bg-accent-500 py-2 text-sm font-semibold text-white transition hover:bg-accent-600",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                            onClick={eventHandler(() =>
                                              saveSubtagEdit(child),
                                            )}
                                          >
                                            {" Save "}
                                          </button>{" "}
                                        </div>{" "}
                                      </>
                                    ) : null}{" "}
                                  </div>{" "}
                                </>
                              );
                            })()
                          : null}{" "}
                      </>
                    }
                  </React.Fragment>
                ))}{" "}
                <div
                  className={["relative inline-block"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <button
                    className={[
                      "flex items-center gap-1 rounded-full py-1 pr-2.5 pl-2 text-xs font-medium text-gray-500 ring-1 ring-gray-200 transition hover:bg-gray-100 dark:text-gray-400 dark:ring-white/10 dark:hover:bg-white/5",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(startAddSubtag)}
                  >
                    {" "}
                    <svg
                      viewBox={"0 0 24 24"}
                      fill={"none"}
                      stroke={"currentColor"}
                      strokeWidth={"2"}
                      className={["size-3"].filter(Boolean).join(" ")}
                    >
                      {" "}
                      <path
                        strokeLinecap={"round"}
                        d={"M12 5v14M5 12h14"}
                      ></path>{" "}
                    </svg>
                    {" Add subtag "}
                  </button>{" "}
                  {addingSubtag.value ? (
                    <>
                      {" "}
                      <button
                        aria-label={"Close add subtag"}
                        className={["fixed inset-0 z-10 cursor-default"]
                          .filter(Boolean)
                          .join(" ")}
                        onClick={eventHandler(
                          () => (addingSubtag.value = false),
                        )}
                      ></button>{" "}
                      <div
                        className={[
                          "origin-top-left animate-pop-in card absolute top-full left-0 z-20 mt-2 w-64 p-4",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <form
                          className={["contents"].filter(Boolean).join(" ")}
                          onSubmit={eventHandler(saveSubtag)}
                        >
                          {" "}
                          <label
                            className={["mb-3 flex flex-col gap-1.5"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <span
                              className={["form-label"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {"Name"}
                            </span>{" "}
                            <Input
                              value={subtagName.value}
                              placeholder={"e.g. certainvoice"}
                              required={true}
                              className={["form-input"]
                                .filter(Boolean)
                                .join(" ")}
                              onChange={eventHandler((event: any) => {
                                subtagName.value = event.currentTarget.value;
                              })}
                            />{" "}
                          </label>{" "}
                          <div
                            className={["mb-3 flex flex-col gap-1.5"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <span
                              className={["form-label"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {"Color"}
                            </span>{" "}
                            <ColorPicker
                              value={subtagHue.value}
                              onselect={(h) => (subtagHue.value = h)}
                            />{" "}
                          </div>{" "}
                          {subtagError.value ? (
                            <>
                              {" "}
                              <p
                                className={[
                                  "mb-2 text-sm text-red-600 dark:text-red-400",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {subtagError.value}
                              </p>{" "}
                            </>
                          ) : null}{" "}
                          <button
                            type={"submit"}
                            className={[
                              "w-full rounded-full bg-accent-500 py-2 text-sm font-semibold text-white transition hover:bg-accent-600",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" Add "}
                          </button>{" "}
                        </form>{" "}
                      </div>{" "}
                    </>
                  ) : null}{" "}
                </div>{" "}
              </div>{" "}
            </div>{" "}
          </div>{" "}
          {pendingTrash.value ? (
            <>
              {" "}
              <Dialog
                onclose={() => (pendingTrash.value = null)}
                children={() => (
                  <>
                    {" "}
                    <p
                      className={[
                        "mb-4 text-sm text-gray-900 dark:text-gray-100",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" Move "}
                      <span
                        className={["font-semibold"].filter(Boolean).join(" ")}
                      >
                        {pendingTrash.value!.label}
                      </span>
                      {" to the bin? "}
                    </p>{" "}
                    <div className={["flex gap-2"].filter(Boolean).join(" ")}>
                      {" "}
                      <button
                        className={[
                          "flex-1 rounded-full px-4 py-2 text-sm font-medium text-gray-600 ring-1 ring-gray-200 transition hover:bg-gray-100 dark:text-gray-300 dark:ring-white/10 dark:hover:bg-white/5",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        onClick={eventHandler(
                          () => (pendingTrash.value = null),
                        )}
                      >
                        {" Cancel "}
                      </button>{" "}
                      <button
                        className={[
                          "flex-1 rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        onClick={eventHandler(() => {
                          if (pendingTrash.value)
                            tagsStore.trash(pendingTrash.value.id);
                          pendingTrash.value = null;
                        })}
                      >
                        {" Move to bin "}
                      </button>{" "}
                    </div>{" "}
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
