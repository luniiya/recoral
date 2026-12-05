/* @refresh reset */
import React from "react";
import {
  state,
  onMount,
  useComponent,
  eventHandler,
} from "$lib/reactivity";
import { formatBytes } from "$lib/format";
import { recordingsStore, type PhoneStorage } from "$lib/recordings";
import ConfirmDialog from "./ConfirmDialog";
// Account page, phone with a server: how much space recordings take on this
// phone, and a Google Photos style "Free up space" that drops the phone
// copy of everything already backed up. Server recordings keep streaming.
export type PhoneStorageCardHandle = {};
export default function PhoneStorageCard(
  __incoming: Record<string, never> & {
    ref?: React.Ref<PhoneStorageCardHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let usage = state<PhoneStorage | null>(null);
    let confirming = state(false);
    let freeing = state(false);
    let freedMessage = state<string | null>(null);
    async function refresh() {
      usage.value = await recordingsStore.phoneStorage();
    }
    onMount(() => {
      void refresh();
    });
    async function freeUp() {
      confirming.value = false;
      freeing.value = true;
      const bytes = usage.value?.backedUp.bytes ?? 0;
      try {
        const count = await recordingsStore.freeUpSpace();
        freedMessage.value = `Freed ${formatBytes(bytes)} from ${count} ${count === 1 ? "recording" : "recordings"}`;
      } finally {
        freeing.value = false;
        await refresh();
      }
    }
    return {
      render: () => {
        const u = usage.value;
        const canFree = !!u && u.backedUp.count > 0 && !freeing.value;
        return (
          <>
            <div className="card w-full p-4">
              <span className="block text-sm font-medium text-gray-900 dark:text-gray-100">
                {"Storage on this phone"}
              </span>
              <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
                {u === null
                  ? "Checking..."
                  : `${formatBytes(u.backedUp.bytes + u.phoneOnly.bytes)} used. ${formatBytes(u.backedUp.bytes)} is backed up and can be removed${u.phoneOnly.count > 0 ? `, ${formatBytes(u.phoneOnly.bytes)} is only on this phone and stays` : ""}.`}
              </span>
              {freedMessage.value ? (
                <span className="mt-1 block text-xs text-accent-600 dark:text-accent-400">
                  {freedMessage.value}
                </span>
              ) : null}
              <button
                className="mt-3 rounded-full border border-gray-300 px-4 py-1.5 text-sm font-medium text-accent-600 transition hover:bg-gray-50 disabled:opacity-50 dark:border-white/15 dark:text-accent-400 dark:hover:bg-white/5"
                disabled={!canFree}
                onClick={eventHandler(() => (confirming.value = true))}
              >
                {freeing.value ? "Freeing up space..." : "Free up space"}
              </button>
            </div>
            {confirming.value && u ? (
              <ConfirmDialog
                confirmLabel={"Free up space"}
                onconfirm={() => void freeUp()}
                onclose={() => (confirming.value = false)}
                message={() => (
                  <>
                    {`Remove the phone copy of ${u.backedUp.count} backed-up ${u.backedUp.count === 1 ? "recording" : "recordings"} (${formatBytes(u.backedUp.bytes)})? They stay on your server and play by streaming. You can download any of them again.`}
                  </>
                )}
              />
            ) : null}
          </>
        );
      },
      exposed: {},
    };
  });
}
