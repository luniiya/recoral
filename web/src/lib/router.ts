import { state } from "./reactivity";
import type { NavigateFunction } from "react-router";
const currentUrl = state(new URL(window.location.href));
export const page = {
  get url() {
    return currentUrl.value;
  },
};
let navigate: NavigateFunction | null = null;
export function attachRouter(next: NavigateFunction) {
  navigate = next;
}
export function updateRouterUrl(url: URL) {
  if (currentUrl.peek().href !== url.href) currentUrl.value = url;
}
export async function goto(
  path: string,
  options?: {
    replaceState?: boolean;
  },
) {
  if (!navigate) throw new Error("Router has not initialized");
  // Initial child layout effects run before the router commits its own effect.
  await Promise.resolve();
  await navigate(path, { replace: options?.replaceState });
}
