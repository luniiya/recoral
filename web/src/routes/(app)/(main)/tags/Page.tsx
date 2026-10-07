/* @refresh reset */
import React from "react";
import {
  state,
  derived,
  useComponent,
  eventHandler,
  Input,
} from "$lib/reactivity";
import ColorPicker from "$lib/components/ColorPicker";
import EmptyState from "$lib/components/EmptyState";
import TagCard from "$lib/components/TagCard";
import { buildTagTree } from "$lib/tagPath";
import { tagsStore } from "$lib/tags";
import { useVimScroll } from "$lib/vimScroll";
export type TagsPageHandle = {};
export default function TagsPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<TagsPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let scrollEl = state<HTMLDivElement | undefined>();
    useVimScroll({ scrollEl: () => scrollEl.value });
    let adding = state(false);
    let name = state("");
    let hue = state(26);
    let error = state("");
    let tree = derived(() => buildTagTree(tagsStore.list));
    function startAdd() {
      name.value = "";
      hue.value = 26;
      error.value = "";
      adding.value = true;
    }
    async function createTag(event: SubmitEvent) {
      event.preventDefault();
      error.value = "";
      try {
        await tagsStore.create(name.value, hue.value);
        adding.value = false;
      } catch (err) {
        error.value = (err as Error).message;
      }
    }
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>{"recoral - Tags"}</title>{" "}
          </>{" "}
          <div
            className={["h-full overflow-y-auto"].filter(Boolean).join(" ")}
            ref={__scope.ref(970, (__el) => {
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
                className={["mb-6 flex items-center justify-between"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <h1
                  className={[
                    "text-lg font-semibold text-gray-900 dark:text-gray-100",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {"Tags"}
                </h1>{" "}
                <div
                  className={["relative inline-block"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <button
                    className={[
                      "flex items-center gap-1.5 rounded-full bg-accent-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent-600",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(startAdd)}
                  >
                    {" "}
                    <svg
                      viewBox={"0 0 24 24"}
                      fill={"none"}
                      stroke={"currentColor"}
                      strokeWidth={"2.2"}
                      className={["size-4"].filter(Boolean).join(" ")}
                    >
                      {" "}
                      <path
                        strokeLinecap={"round"}
                        d={"M12 5v14M5 12h14"}
                      ></path>{" "}
                    </svg>
                    {" Add tag "}
                  </button>{" "}
                  {adding.value ? (
                    <>
                      {" "}
                      <button
                        aria-label={"Close add tag"}
                        className={["fixed inset-0 z-10 cursor-default"]
                          .filter(Boolean)
                          .join(" ")}
                        onClick={eventHandler(() => (adding.value = false))}
                      ></button>{" "}
                      <div
                        className={[
                          "card absolute top-full right-0 z-20 mt-2 w-72 p-5",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <form
                          className={["flex flex-col gap-4"]
                            .filter(Boolean)
                            .join(" ")}
                          onSubmit={eventHandler(createTag)}
                        >
                          {" "}
                          <label
                            className={["flex flex-col gap-1.5"]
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
                              value={name.value}
                              placeholder={"e.g. Ideas"}
                              required={true}
                              className={["form-input"]
                                .filter(Boolean)
                                .join(" ")}
                              onChange={eventHandler((event: any) => {
                                name.value = event.currentTarget.value;
                              })}
                            />{" "}
                          </label>{" "}
                          <div
                            className={["flex flex-col gap-1.5"]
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
                              value={hue.value}
                              onselect={(h) => (hue.value = h)}
                            />{" "}
                          </div>{" "}
                          {error.value ? (
                            <>
                              {" "}
                              <p
                                className={[
                                  "text-sm text-red-600 dark:text-red-400",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {error.value}
                              </p>{" "}
                            </>
                          ) : null}{" "}
                          <button
                            type={"submit"}
                            className={[
                              "rounded-full bg-accent-500 py-2 text-sm font-semibold text-white transition hover:bg-accent-600",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" Add tag "}
                          </button>{" "}
                        </form>{" "}
                      </div>{" "}
                    </>
                  ) : null}{" "}
                </div>{" "}
              </div>{" "}
              {tagsStore.loaded ? (
                <>
                  {" "}
                  {tree.value.length > 0 ? (
                    <>
                      {" "}
                      <div
                        className={["flex flex-col gap-3"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        {tree.value.map((node, __index) => (
                          <React.Fragment key={node.path}>
                            {
                              <>
                                {" "}
                                <TagCard node={node} />{" "}
                              </>
                            }
                          </React.Fragment>
                        ))}{" "}
                      </div>{" "}
                    </>
                  ) : (
                    <>
                      {" "}
                      <EmptyState message={"No tags yet"} />{" "}
                    </>
                  )}{" "}
                </>
              ) : null}{" "}
            </div>{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
