/* @refresh reset */
import React from "react";
import { onMount, useComponent } from "$lib/reactivity";
import { shouldHandleVimKey } from "$lib/vimKeyGate";
export type VimSearchHandlerHandle = {};
export default function VimSearchHandler(
  __incoming: Record<string, never> & {
    ref?: React.Ref<VimSearchHandlerHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    function focusVisibleSearchInput() {
      const inputs = document.querySelectorAll<HTMLInputElement>(
        'input[type="search"]',
      );
      for (const input of inputs) {
        if (input.offsetParent !== null) {
          input.focus();
          input.select();
          return;
        }
      }
    }
    onMount(() => {
      function onKeydown(event: KeyboardEvent) {
        if (event.key !== "/") return;
        if (!shouldHandleVimKey(event)) return;
        event.preventDefault();
        focusVisibleSearchInput();
      }
      window.addEventListener("keydown", onKeydown);
      return () => window.removeEventListener("keydown", onKeydown);
    });
    return { render: () => <></>, exposed: {} };
  });
}
