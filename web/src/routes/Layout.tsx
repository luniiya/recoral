/* @refresh reset */
import React from "react";
import {
  reactiveEffect,
  onMount,
  prop,
  useComponent,
  type Snippet,
} from "$lib/reactivity";
import "../app.css";
import { goto } from "$lib/router";
import { page } from "$lib/router";
import { applyAccentHue, cacheAccentHue } from "$lib/accent";
import { auth } from "$lib/auth";
import { bootLog } from "$lib/bootLog";
import { startupMark, startupMarkAfterPaint } from "$lib/startupMark";
import LogoWordmark from "$lib/components/LogoWordmark";
import { clearMediaSession } from "$lib/mediaSession";
import { mobileBack } from "$lib/mobileBack";
import { onboarding } from "$lib/onboarding";
import { outboxStore } from "$lib/outbox";
import { isNativePlatform } from "$lib/platform";
import { realtimeStore } from "$lib/realtime";
import { syncStore } from "$lib/sync";
import { systemAccentStore } from "$lib/systemAccent";
import { themeStore } from "$lib/theme";
import { vimZone } from "$lib/vimZone";
import { vimPreference } from "$lib/vimPreference";
import { wavySeekStore } from "$lib/wavySeek";

type Props = { children: Snippet };
export type RootLayoutHandle = {};
export default function RootLayout(
  __incoming: Props & {
    ref?: React.Ref<RootLayoutHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let children = prop<Snippet>(__props, "children", undefined, false);
    bootLog(
      "root layout: module evaluated, native =",
      isNativePlatform(),
      "onboarding.mode =",
      onboarding.mode,
    );
    reactiveEffect(() => {
      if (!isNativePlatform()) return;
      if (onboarding.mode === null && page.url.pathname !== "/setup") {
        bootLog("root layout: no onboarding mode yet, redirecting to /setup");
        goto("/setup");
      }
    });
    reactiveEffect(() => {
      if (isNativePlatform() && onboarding.mode === null) {
        bootLog("root layout: skipping auth refresh, no server picked yet");
        auth.skipRefresh();
        return;
      }
      bootLog("root layout: calling auth.refresh()");
      auth.refresh();
    });
    reactiveEffect(() => {
      bootLog("root layout: auth.loading =", auth.loading);
    });
    reactiveEffect(() => {
      // Also right after logging in from offline mode, so the phone's
      // library starts uploading without waiting for an app restart.
      if (isNativePlatform() && auth.user && !onboarding.isOffline) {
        syncStore.init();
        void syncStore.flush();
      }
    });
    reactiveEffect(() => {
      // Offline mode has no server to listen to.
      if (auth.user && !onboarding.isOffline) realtimeStore.connect();
      else realtimeStore.disconnect();
      return () => realtimeStore.disconnect();
    });
    reactiveEffect(() => {
      if (!auth.user) return;
      const hue = systemAccentStore.effectiveHue(auth.user.accentHue);
      applyAccentHue(hue);
      cacheAccentHue(hue);
    });
    onMount(() => {
      const listeners = new AbortController();
      let active = true;
      const nativeHandles: (() => Promise<void>)[] = [];
      const listen = (
        name: string,
        callback: any,
        options: AddEventListenerOptions = {},
      ) =>
        window.addEventListener(name, callback, {
          ...options,
          signal: listeners.signal,
        });
      const onNative = (
        promise: Promise<{
          remove: () => Promise<void>;
        }>,
      ) => {
        void promise.then((handle) => {
          if (active) nativeHandles.push(() => handle.remove());
          else void handle.remove();
        });
      };
      bootLog("root layout: onMount fired");
      startupMark("first-commit");
      startupMarkAfterPaint("first-paint");
      themeStore.init();
      wavySeekStore.init();
      vimPreference.init();
      // Trackpad pinch and ctrl+scroll both fire as a 'wheel' event with
      // ctrlKey set (that's how Chrome/Firefox represent pinch-zoom on a
      // trackpad, there's no separate gesture event for it outside Safari),
      // blocking that stops desktop browser zoom the same way touch-action
      // stops it on mobile. Safari also fires legacy gesture events for
      // actual pinch, not wheel, so that's blocked separately below.
      //
      // Only applies to the native app and an installed PWA (both feel like
      // "an app", zooming is jarring, matches native mobile's touch-action
      // zoom block), not a plain desktop browser tab: there, zooming is
      // completely normal browser behavior a user might genuinely want, and
      // blocking it there was the actual bug, this whole block used to fire
      // unconditionally everywhere with no exception for that case.
      const shouldBlockZoom =
        isNativePlatform() ||
        window.matchMedia("(display-mode: standalone)").matches;
      const onWheel = (event: WheelEvent) => {
        if (event.ctrlKey && shouldBlockZoom) event.preventDefault();
      };
      listen("wheel", onWheel, { passive: false });
      if (shouldBlockZoom) {
        const onGesture = (event: Event) => event.preventDefault();
        listen("gesturestart", onGesture);
        listen("gesturechange", onGesture);
      }
      // -webkit-touch-callout:none (app.css) only stops iOS Safari's own
      // long-press callout. On Android/Chrome (which is what the plain mobile
      // web version runs in, unlike the Capacitor APK's WebView, which never
      // hit this) a long enough touch-and-hold fires a real 'contextmenu'
      // event instead, popping the browser's right-click-style menu right on
      // top of RecordingCard's own hold-to-select gesture. Same "native-
      // feeling app, not a document" reasoning as the touch-callout rule:
      // blocked on touch, everywhere except text inputs (still need it there
      // for copy/paste). A real desktop right-click is a completely normal,
      // wanted thing (e.g. right-click-copy on the now-selectable transcript
      // text) and must not be swallowed too: 'contextmenu' itself can't tell
      // touch from mouse directly, so the most recent pointer type is tracked
      // via 'pointerdown' instead. This used to block unconditionally,
      // killing right-click everywhere on desktop, confirmed a real bug.
      let lastPointerWasTouch = false;
      listen(
        "pointerdown",
        (event: PointerEvent) => {
          lastPointerWasTouch = event.pointerType !== "mouse";
        },
        { capture: true },
      );
      const onContextMenu = (event: MouseEvent) => {
        if (!lastPointerWasTouch) return;
        const target = event.target as HTMLElement;
        // .select-text: the transcript body (RecordingDetail.tsx) is the
        // one other place selection is deliberately turned back on outside
        // a real input, same reasoning as those, blocking this here was
        // swallowing the native Copy toolbar Android pops up over a touch
        // selection, even though the selection itself still worked.
        if (target.closest("input, textarea, [contenteditable], .select-text"))
          return;
        event.preventDefault();
      };
      listen("contextmenu", onContextMenu);
      // See vimZone.ts: gates the j/k/l/h list-navigation shortcuts
      // (and drives their little NORMAL/INSERT status indicator) so they
      // never fire while actually typing into a title/description/search.
      //
      // Defer focus-driven signal writes until React finishes replacing
      // the focused node during its current commit.
      function onFocusIn(event: FocusEvent) {
        const isTyping = !!(event.target as HTMLElement | null)?.closest(
          "input, textarea, [contenteditable]",
        );
        setTimeout(() => vimZone.setTyping(isTyping), 0);
      }
      function onFocusOut() {
        setTimeout(() => vimZone.setTyping(false), 0);
      }
      listen("focusin", onFocusIn);
      listen("focusout", onFocusOut);
      if (!isNativePlatform() && "serviceWorker" in navigator) {
        navigator.serviceWorker.register("/service-worker.js");
      }
      if (isNativePlatform()) void outboxStore.init();
      if (isNativePlatform()) void systemAccentStore.init();
      if (isNativePlatform()) {
        // Registering any listener here replaces Capacitor's default
        // behavior entirely, so we have to reimplement the fallback
        // (history back, else exit) ourselves for the no-open-panel case.
        import("@capacitor/app").then(({ App }) => {
          onNative(
            App.addListener("backButton", ({ canGoBack }) => {
              if (mobileBack.handler) {
                mobileBack.handler();
              } else if (canGoBack) {
                window.history.back();
              } else {
                App.exitApp();
              }
            }),
          );
          // The Android system media notification (navigator.mediaSession,
          // set up per-open-player in AudioPlayer.tsx) otherwise outlives
          // the app: backgrounding stops the WebView's JS from running at
          // all, so the notification's own play/pause/seek buttons go dead
          // (nothing left to handle those taps) while the notification
          // itself just sits there looking usable. AudioPlayer's own
          // onDestroy cleanup only covers the component actually
          // unmounting (closing the detail panel, navigating away), never
          // backgrounding/closing the whole app, which doesn't unmount
          // anything. Clearing it here on isActive:false covers exactly
          // that gap.
          onNative(
            App.addListener("appStateChange", ({ isActive }) => {
              if (!isActive) clearMediaSession();
            }),
          );
        });
      }
      return () => {
        active = false;
        listeners.abort();
        nativeHandles.forEach((remove) => void remove());
      };
    });
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <link rel={"icon"} href={"/favicon.ico"} sizes={"32x32"} />{" "}
            <link
              rel={"icon"}
              type={"image/png"}
              sizes={"32x32"}
              href={"/favicon-32.png"}
            />{" "}
            <link
              rel={"icon"}
              type={"image/png"}
              sizes={"16x16"}
              href={"/favicon-16.png"}
            />{" "}
          </>{" "}
          {auth.loading ? (
            <>
              {" "}
              {/*  Only reached on a genuine first-ever login on this device/browser
                             (no cached user to show meanwhile), and bounded to ~8s by
                             auth.refresh()'s own request timeout, not an indefinite spinner.  */}{" "}
              <div
                className={[
                  "flex min-h-dvh items-center justify-center bg-white dark:bg-black",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <div className={["animate-pulse"].filter(Boolean).join(" ")}>
                  {" "}
                  <LogoWordmark
                    size={"size-10"}
                    textSize={"text-xl"}
                    colored={true}
                  />{" "}
                </div>{" "}
              </div>{" "}
            </>
          ) : (
            <> {children.value()} </>
          )}
        </>
      ),
      exposed: {},
    };
  });
}
