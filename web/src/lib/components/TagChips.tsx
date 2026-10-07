/* @refresh reset */
import React from "react";
import { prop, useComponent } from "$lib/reactivity";
import type { Tag } from "@recoral/shared";
import { parentTag, tagBreadcrumb } from "$lib/tagPath";
import TagChip from "./TagChip";
interface Props {
  tags: Tag[];
  allTags: Tag[];
  selected: string[];
  ontoggle: (tagId: string) => void;
}
export type TagChipsHandle = {};
export default function TagChips(
  __incoming: Props & {
    ref?: React.Ref<TagChipsHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let tags = prop<Props["tags"]>(__props, "tags", undefined, false),
      allTags = prop<Props["allTags"]>(__props, "allTags", undefined, false),
      selected = prop<Props["selected"]>(__props, "selected", undefined, false),
      ontoggle = prop<Props["ontoggle"]>(__props, "ontoggle", undefined, false);
    return {
      render: () => (
        <>
          {" "}
          {tags.value.length > 0 ? (
            <>
              {" "}
              <div
                className={["flex flex-wrap gap-1.5"].filter(Boolean).join(" ")}
              >
                {" "}
                {tags.value.map((tag, __index) => (
                  <React.Fragment key={tag.id}>
                    {
                      <>
                        {" "}
                        <TagChip
                          tag={tag}
                          label={tagBreadcrumb(tag.name)}
                          parentHue={parentTag(tag, allTags.value)?.hue ?? null}
                          selected={selected.value.includes(tag.id)}
                          deleteIcon={"cross"}
                          onclick={() => ontoggle.value(tag.id)}
                          ondelete={
                            selected.value.includes(tag.id)
                              ? () => ontoggle.value(tag.id)
                              : undefined
                          }
                        />{" "}
                      </>
                    }
                  </React.Fragment>
                ))}{" "}
              </div>{" "}
            </>
          ) : null}
        </>
      ),
      exposed: {},
    };
  });
}
