// Small helpers for the shared animations in app.css.

const mobile = () => window.matchMedia("(max-width: 767px)").matches;
const reduced = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Plays the opened recording's slide-out (phone layout) before `done`
 * actually closes it. On desktop the panel is part of the layout, so it
 * just closes.
 */
export function slideClose(done: () => void) {
  const el = document.querySelector<HTMLElement>("[data-detail-screen]");
  if (!el || !mobile() || reduced() || el.classList.contains("screen-out")) {
    done();
    return;
  }
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    done();
  };
  el.classList.remove("screen-in");
  el.classList.add("screen-out");
  el.addEventListener("animationend", finish, { once: true });
  setTimeout(finish, 300);
}

/**
 * Ref for a segmented control (Audio / Transcription / Voice and the like):
 * slides its `.tab-indicator` child under whichever option has
 * `data-active`, instead of the highlight jumping.
 */
export function segmentedIndicator() {
  return (el: HTMLElement | null) => {
    if (!el) return;
    let first = true;
    const place = () => {
      const pill = el.querySelector<HTMLElement>(":scope > .tab-indicator");
      const on = el.querySelector<HTMLElement>(":scope > [data-active]");
      if (!pill) return;
      if (!on) {
        pill.style.opacity = "0";
        return;
      }
      if (first) pill.style.transition = "none";
      pill.style.opacity = "1";
      pill.style.width = `${on.offsetWidth}px`;
      pill.style.translate = `${on.offsetLeft}px 0`;
      if (first) {
        void pill.offsetWidth;
        pill.style.transition = "";
        first = false;
      }
    };
    place();
    const mo = new MutationObserver(place);
    mo.observe(el, { attributes: true, subtree: true, childList: true, attributeFilter: ["data-active"] });
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => {
      mo.disconnect();
      ro.disconnect();
    };
  };
}

// Record button -> stop button morph. The record button remembers where it
// was when tapped; the stop button, when it appears, flies in from there,
// grows and turns from the accent colour to red while its dot becomes a
// square. Recording can take a moment to start (mic permission), so the
// origin stays valid for a few seconds.
let morphOrigin: { rect: DOMRect; color: string; at: number } | null = null;

export function rememberMorphOrigin(el: Element) {
  morphOrigin = {
    rect: el.getBoundingClientRect(),
    color: getComputedStyle(el).backgroundColor,
    at: performance.now(),
  };
}

export function morphFromOrigin(el: HTMLElement | null) {
  const o = morphOrigin;
  if (!el || !o) return;
  morphOrigin = null;
  if (performance.now() - o.at > 5000 || reduced()) return;
  const t = el.getBoundingClientRect();
  if (!t.width) return;
  const dx = o.rect.left + o.rect.width / 2 - (t.left + t.width / 2);
  const dy = o.rect.top + o.rect.height / 2 - (t.top + t.height / 2);
  const s = o.rect.width / t.width;
  const easing = "cubic-bezier(0.22, 1, 0.36, 1)";
  el.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${s})`, backgroundColor: o.color },
      { transform: `translate(${dx * 0.15}px, ${dy * 0.15}px) scale(1.08)`, offset: 0.7 },
      { transform: "none", backgroundColor: getComputedStyle(el).backgroundColor },
    ],
    { duration: 600, easing },
  );
  const icon = el.firstElementChild as HTMLElement | null;
  icon?.animate(
    [{ borderRadius: "999px", transform: "scale(1)" }, { borderRadius: "999px", transform: "scale(0.8)", offset: 0.3 }, { borderRadius: getComputedStyle(icon).borderRadius, transform: "scale(1)" }],
    { duration: 600, easing },
  );
}
