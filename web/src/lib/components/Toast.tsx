/* @refresh reset */
import React from "react";
import { useComponent } from "$lib/reactivity";
import { toastStore } from "$lib/toast";
export type ToastHandle = {};
export default function Toast(
  __incoming: Record<string, never> & { ref?: React.Ref<ToastHandle> },
) {
  return useComponent(__incoming, () => ({
    exposed: {},
    render: () => {
      const t = toastStore.current;
      if (!t) return null;
      return (
        <div className="pointer-events-none fixed inset-x-0 top-[calc(1rem+var(--safe-area-inset-top,env(safe-area-inset-top)))] z-50 flex justify-center px-4">
          <button
            key={t.id}
            onClick={() => toastStore.dismiss()}
            className={[
              "animate-pop-in pointer-events-auto rounded-full px-4 py-2 text-sm font-medium shadow-lg",
              t.error ? "bg-red-600 text-white" : "bg-gray-900 text-white dark:bg-white dark:text-gray-900",
            ].join(" ")}
          >
            {t.text}
          </button>
        </div>
      );
    },
  }));
}
