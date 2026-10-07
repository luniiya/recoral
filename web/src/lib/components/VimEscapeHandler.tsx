/* @refresh reset */
import React from "react";
import { onMount, useComponent } from "$lib/reactivity";
import { vimZone } from "$lib/vimZone";
export type VimEscapeHandlerHandle = {};
export default function VimEscapeHandler(
  __incoming: Record<string, never> & {
    ref?: React.Ref<VimEscapeHandlerHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    onMount(() => {
      function onKeydown(event: KeyboardEvent) {
        if (event.key !== "Escape" || vimZone.isTyping) return;
        vimZone.disable();
      }
      window.addEventListener("keydown", onKeydown);
      return () => window.removeEventListener("keydown", onKeydown);
    });
    return { render: () => <></>, exposed: {} };
  });
}
