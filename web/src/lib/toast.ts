import { state } from "$lib/reactivity";
// One short message at a time ("Saved to Downloads"), for actions that
// otherwise finish silently.
export interface ToastMessage {
  id: number;
  text: string;
  error: boolean;
}
let current = state<ToastMessage | null>(null);
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
function show(text: string, error = false) {
  clearTimeout(timer);
  const id = ++seq;
  current.value = { id, text, error };
  timer = setTimeout(() => {
    if (current.value?.id === id) current.value = null;
  }, error ? 4000 : 2500);
}
export const toastStore = {
  get current() {
    return current.value;
  },
  show,
  error: (text: string) => show(text, true),
  dismiss() {
    clearTimeout(timer);
    current.value = null;
  },
};
