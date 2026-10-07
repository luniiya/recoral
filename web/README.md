# recoral web

React and TypeScript frontend shared by the browser, installed PWA, and Capacitor Android app. Vite builds the static SPA into `web/build`, which the Bun API server serves in production and Capacitor packages without a separate mobile UI.

## Development

Install workspace dependencies from the repository root with `bun install`. Run `./start-dev.sh` to start the API on port 7245 and the web app on port 5173, or run `bun run --cwd web dev` separately. Vite proxies `/api` to the local API server.

```sh
bun run --cwd web check
bun run --cwd web build
bun run --cwd web preview
```

## Frontend structure

- `src/main.tsx` defines the React Router route tree. Existing URLs and main, settings, admin, and authentication layout boundaries are retained.
- `src/lib/components` contains the shared React controls. Tailwind v4, `src/app.css`, static assets, and small scoped animation/control styles retain the existing design.
- `src/lib/*.ts` contains domain actions and stores. `state` and `derived` in `src/lib/reactivity.tsx` use `@preact/signals-react`, whose React subscriptions use `useSyncExternalStore`. This is a React DOM application.
- `useComponent` initializes long-lived callback closures once and subscribes only to signals read by its render function. Register owned services through `onMount`, `onDestroy`, and `reactiveEffect` inside its initializer; these run after React commits and are disposed on unmount, including development Strict Mode remounts. Call React hooks in the component itself, outside this initializer. The Fast Refresh reset annotation remounts edited components so their retained render and service closures pick up code changes.
- Update arrays and domain objects immutably through their signal's `.value`. DOM/media objects remain refs. Bound component fields expose explicit change callbacks, such as `onValueChange`; the `Input` control preserves native change-on-blur behavior for unbound edits.

The API, shared types, Capacitor plugins, authentication formats, and persisted storage keys are compatible with the previous frontend. Account-free offline mode retains its existing placeholder; signed-in Android recording remains local-first.

## Browser checks

```sh
cd web
bunx playwright install chromium
bun run test:e2e
```

The suite uses deterministic API fixtures and a simulated Capacitor bridge. It covers routes, browser microphone capture, recording edits/playback, export downloads, authentication, filters, portals, selection, windowed lists, onboarding, outbox persistence/reconnection, and native listener cleanup. Set `RECORAL_CHROMIUM` to use an existing Chromium executable, or `RECORAL_TEST_URL` to test an already-running app.

Visual comparison is optional. Run the pre-migration app from a separate checkout, then set `RECORAL_REFERENCE_URL` to its development URL when running `bun run test:e2e`. The suite captures the reference and compares desktop/mobile, light/dark, and recording-detail screenshots. Baselines and failure artifacts are temporary files, outside the repository. After capturing them, use `RECORAL_COMPARE_SNAPSHOTS=1` to recheck a production build against those same images without running the reference app. Keep the Chromium executable and version the same when capturing and comparing images.

To also verify the service worker cache upgrade and offline shell reload, run against a production server with `RECORAL_TEST_URL=http://127.0.0.1:7245 RECORAL_PRODUCTION_TEST=1 bun run test:e2e`.

## Android

```sh
bun run --cwd web build
cd mobile
bun run sync
cd android
./gradlew assembleDebug
```

Bridge tests cannot verify Android foreground services or real microphone/hardware controls. Before release, check recording with the screen locked, background playback, airplane-mode recording/reconnection, microphone denial, sharing, device color, and hardware Back on a device or emulator.
