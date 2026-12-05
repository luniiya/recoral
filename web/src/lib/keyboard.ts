import { state } from "$lib/reactivity";
// Whether the on-screen keyboard is (very likely) up, so the bottom navbar
// can get out of the way and the floating search bar can sit right on top
// of the keyboard. Touch devices only.
//
// The WebView has no direct keyboard event without a plugin, so: a text
// field having focus means the keyboard is up. Android can also close the
// keyboard with the back gesture while the field keeps focus; that shows up
// as the visible screen growing back, and then the field is blurred so
// everything returns to normal.
let open = state(false);

const TEXT_INPUTS = new Set(["text", "search", "email", "url", "tel", "password", "number", ""]);
function isTextField(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly;
  if (el instanceof HTMLInputElement)
    return TEXT_INPUTS.has(el.getAttribute("type") ?? "") && !el.readOnly;
  return (el as HTMLElement).isContentEditable === true;
}

if (typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches) {
  const sync = () => {
    open.value = isTextField(document.activeElement);
  };
  document.addEventListener("focusin", sync);
  document.addEventListener("focusout", () => setTimeout(sync, 0));

  const vv = window.visualViewport;
  if (vv) {
    let width = vv.width;
    let full = vv.height;
    let shrunk = false;
    vv.addEventListener("resize", () => {
      if (Math.abs(vv.width - width) > 1) {
        // rotated or resized: start over
        width = vv.width;
        full = vv.height;
        shrunk = false;
        return;
      }
      if (!open.value) {
        full = Math.max(full, vv.height);
        shrunk = false;
        return;
      }
      if (vv.height < full - 150) shrunk = true;
      else if (shrunk && vv.height > full - 100) {
        shrunk = false;
        (document.activeElement as HTMLElement | null)?.blur();
      }
    });
  }
}

export const keyboardStore = {
  get open() {
    return open.value;
  },
};
