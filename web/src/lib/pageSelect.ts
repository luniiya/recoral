import { state } from "$lib/reactivity";
// Bin needs its own Restore/Delete-forever selection (see bin/Page.tsx),
// separate from the global multi-select in selection.ts used by
// Recordings/Favourites/Archive, but still wants its "Select" button to live
// in the same shared top-bar spot as those pages, not buried in its own page
// body. Same bridging idea as mobileBack.ts/tabTap.ts: the page
// registers a callback here, the shared (main)/Layout.tsx header calls it.
let onStartSelecting = state<(() => void) | null>(null);
function register(fn: () => void) {
  onStartSelecting.value = fn;
}
function clear() {
  onStartSelecting.value = null;
}
export const pageSelectStore = {
  get onStartSelecting() {
    return onStartSelecting.value;
  },
  register,
  clear,
};
