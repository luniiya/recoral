import { state, untrack } from "$lib/reactivity";
import type { User } from "@recoral/shared";
import { api } from "./api";
import { bootLog } from "./bootLog";
import { type Account, readLocalCache, writeLocalCache } from "./localCache";
import { onboarding } from "./onboarding";
import { isNativePlatform } from "./platform";
// Offline mode has no account, but the app still wants a "user" (the guard
// in (app)/Layout.tsx, the avatar, the accent color), so it gets a local
// profile kept on the phone. Never sent anywhere.
const LOCAL_PROFILE_KEY = "recoral_local_profile";
function readLocalProfile(): User {
  return readLocalCache<User>(LOCAL_PROFILE_KEY, {
    id: "local",
    username: "Me",
    email: null,
    createdAt: new Date().toISOString(),
    accentHue: 250,
    avatar: null,
    isAdmin: false,
    storageLimitMb: null,
    usernameChangedAt: null,
  });
}
// Cached alongside the token so a native app opened with no network at all
// (local-first mobile's whole point) starts out logged in with last-known
// account info instead of bouncing to a login screen there'd be no way to
// actually submit while offline anyway.
const CACHED_USER_KEY = "recoral_cached_user";
function cachedUser(): User | null {
  if (onboarding.isOffline) return readLocalProfile();
  const cached = readLocalCache<{ serverUrl: string; user: User } | null>(
    CACHED_USER_KEY, null,
  );
  return cached?.serverUrl === api.baseUrl && api.token ? cached.user ?? null : null;
}
const user = state<User | null>(cachedUser());
function owner(next: User | null): Account | null {
  return next && !onboarding.isOffline && next.id !== "local"
    ? { serverUrl: api.baseUrl, userId: next.id }
    : null;
}
// Object identity also distinguishes logout followed by login to the same account.
const session = state(owner(user.value));
export function currentAccount() {
  const account = session.value;
  return account?.serverUrl === api.baseUrl && !onboarding.isOffline ? account : null;
}
const listeners = new Set<() => void>();
export function onAccountChange(reset: () => void) {
  listeners.add(reset);
  reset();
}
let generation = 0;
function stillCurrent(start: number, url: string) {
  return generation === start && api.baseUrl === url && !onboarding.isOffline;
}
// Only true when there's genuinely nothing to show yet (first-ever login on
// this device/browser). A cached user means the app renders instantly with
// that stale-but-usable state while refresh() reconciles with the server in
// the background, same "cache first, reconcile after" treatment tags and
// recordings already get, rather than blocking the entire app behind a
// network round trip that (confirmed via bootLog while chasing the
// slow-loading bug) can take anywhere from milliseconds to minutes when the
// server is unreachable, since nothing timed it out.
let loading = state(user.value === null);
// Doesn't apply the accent itself: the root layout's effect owns that,
// since the effective hue also depends on systemAccentStore (Android system
// color can override the user's own accentHue), which this module doesn't
// know about.
function setUser(next: User | null) {
  const account = owner(next);
  const old = session.value;
  generation++;
  refreshPromise = null;
  if (!account || old?.userId !== account.userId || old.serverUrl !== account.serverUrl) {
    session.value = account;
    untrack(() => listeners.forEach((reset) => reset()));
  }
  user.value = next;
  loading.value = false;
  if (account) writeLocalCache(CACHED_USER_KEY, { serverUrl: account.serverUrl, user: next });
  else if (typeof localStorage !== "undefined") localStorage.removeItem(CACHED_USER_KEY);
}
let refreshPromise: Promise<void> | null = null;
function refresh(): Promise<void> {
  if (refreshPromise) return refreshPromise;
  const request = untrack(performRefresh).finally(() => {
    if (refreshPromise === request) refreshPromise = null;
  });
  refreshPromise = request;
  return request;
}
async function performRefresh() {
  const start = generation;
  const url = api.baseUrl;
  if (untrack(() => onboarding.isOffline)) {
    setUser(readLocalProfile());
    bootLog("auth.refresh: offline mode, using the local profile");
    return;
  }
  // Only block rendering when there's no cached user to show meanwhile, see
  // the comment on `loading`'s declaration above. A background reconcile
  // (there's already a user shown) must never flip this back to true, or
  // every refresh would blank the whole app again.
  //
  // untrack() here matters a lot more than it looks: this read runs
  // synchronously (before the first await below), so without it, whatever
  // effect *called* refresh() (the root layout's, see Layout.tsx)
  // implicitly picks up `user` as one of its own reactive dependencies,
  // even though it's read inside a different function/file entirely,
  // Signal dependency tracking is based on the synchronous call stack,
  // not lexical scope. Since every refresh() call reassigns `user` to a
  // brand-new object (setUser() below, from a fresh res.json() each time),
  // that "accidental" dependency made the calling effect re-run on every
  // single refresh, which called refresh() again, forever, confirmed via a
  // real capture: 118 GET /api/auth/me calls in a few seconds from one
  // page load, a genuine self-inflicted request storm against the server.
  const hadUser = untrack(() => user.value !== null);
  if (!hadUser) loading.value = true;
  const startedAt = Date.now();
  // Same untrack() reasoning as `hadUser` above, api.baseUrl is also
  // signal-backed, and this argument gets evaluated (a synchronous read)
  // before bootLog() is even called, regardless of whether bootLog's own
  // body ends up logging anything.
  bootLog(
    "auth.refresh: start, baseUrl =",
    untrack(() => JSON.stringify(api.baseUrl)) || "(same-origin)",
  );
  // Diagnostic only, see bootLog.ts: distinguishes "device has no network at
  // all" from "device is online but the server specifically isn't
  // responding", which look identical from a plain fetch() rejection alone.
  if (isNativePlatform()) {
    try {
      const { Network } = await import("@capacitor/network");
      const status = await Network.getStatus();
      bootLog("auth.refresh: device network status =", JSON.stringify(status));
    } catch (err) {
      bootLog("auth.refresh: could not read device network status:", err);
    }
  }
  try {
    // Bounded so a background reconcile against an unreachable server
    // settles in a predictable ~8s (matching the setup page's own
    // server-check timeout) instead of however long the OS network stack
    // takes to give up on its own, confirmed to range from milliseconds to
    // over two minutes.
    const res = await api.fetch("/api/auth/me", {
      credentials: "include",
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const profile = await res.json();
      if (!stillCurrent(start, url)) return;
      setUser(profile);
      bootLog(
        `auth.refresh: ok, logged in (${Date.now() - startedAt}ms total)`,
      );
    } else if (res.status === 401) {
      // Server explicitly says this session is invalid, a real logout.
      if (!stillCurrent(start, url)) return;
      api.setToken(null);
      setUser(null);
      bootLog(
        `auth.refresh: 401, session invalid (${Date.now() - startedAt}ms total)`,
      );
    } else {
      bootLog(
        `auth.refresh: unexpected status ${res.status}, keeping cached user (${Date.now() - startedAt}ms total)`,
      );
    }
    // Any other non-ok response: leave the cached user alone rather than
    // logging out over a transient server error.
  } catch (err) {
    // Couldn't reach the server at all. Stay logged in with whatever's
    // cached rather than forcing a login screen there'd be no way to
    // actually use offline anyway.
    bootLog(
      `auth.refresh: unreachable, keeping cached user (${Date.now() - startedAt}ms total):`,
      err,
    );
  } finally {
    if (generation === start) loading.value = false;
    bootLog(
      `auth.refresh: done, loading = false (${Date.now() - startedAt}ms total)`,
    );
  }
}
// Mobile, before a server is picked: there's nothing to check yet, but the
// loading gate still needs to clear or the whole app stays stuck behind a
// permanent "Loading…" screen, including the setup picker itself.
function skipRefresh() {
  loading.value = false;
}
async function submit(path: string, body: Record<string, unknown>) {
  // A refresh begun on the login screen must not invalidate a later login.
  const start = ++generation;
  refreshPromise = null;
  const url = api.baseUrl;
  const res = await api.fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!stillCurrent(start, url)) return;
  if (!res.ok) throw new Error(data.error ?? "Something went wrong");
  const { token, ...userData } = data as User & {
    token?: string;
  };
  // Never leave an old profile paired with a new token if storage fills up.
  if (typeof localStorage !== "undefined") localStorage.removeItem(CACHED_USER_KEY);
  api.setToken(token ?? null);
  setUser(userData as User);
}
async function login(identifier: string, password: string) {
  await submit("/api/auth/login", { identifier, password });
}
async function register(
  username: string,
  password: string,
  email: string,
  accentHue: number,
) {
  await submit("/api/auth/register", {
    username,
    password,
    email: email || null,
    accentHue,
  });
}
async function updateAccount(updates: {
  accentHue?: number;
  avatar?: string | null;
  username?: string;
  email?: string | null;
  password?: string;
  currentPassword?: string;
}) {
  const start = generation;
  const url = api.baseUrl;
  if (onboarding.isOffline) {
    const next: User = { ...readLocalProfile() };
    if (updates.accentHue !== undefined) next.accentHue = updates.accentHue;
    if (updates.avatar !== undefined) next.avatar = updates.avatar;
    if (updates.username?.trim()) next.username = updates.username.trim();
    writeLocalCache(LOCAL_PROFILE_KEY, next);
    user.value = next;
    return;
  }
  const res = await api.fetch("/api/account", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(updates),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Something went wrong");
  if (!stillCurrent(start, url)) return;
  setUser(data as User);
}
async function deleteAccount(currentPassword: string) {
  const start = generation;
  const url = api.baseUrl;
  const res = await api.fetch("/api/account", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ currentPassword }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error ?? "Something went wrong");
  }
  if (!stillCurrent(start, url)) return;
  api.setToken(null);
  setUser(null);
}
// Offline mode -> "Connect to a server": drop the local profile as the
// current user so the login screen shows; the profile itself stays saved.
function leaveOfflineProfile() {
  setUser(null);
}
function logout() {
  // Telling the server is best-effort and must never block clearing the
  // local session, which has to work instantly even fully offline (this was
  // exactly the "sign out button does nothing offline" bug: the old code
  // awaited this call first, so an unreachable server just hung forever
  // with no timeout). Fired before setToken(null) below so the request
  // still captures the real Authorization header while it's building, not
  // after it's already been cleared.
  api
    .fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
      signal: AbortSignal.timeout(8000),
    })
    .catch(() => {
      // Couldn't reach the server to invalidate the session there.
      // Nothing more to do locally, already logged out below regardless.
    });
  api.setToken(null);
  setUser(null);
}
export const auth = {
  get user() {
    return user.value;
  },
  get loading() {
    return loading.value;
  },
  refresh,
  skipRefresh,
  login,
  register,
  updateAccount,
  deleteAccount,
  logout,
  leaveOfflineProfile,
};
