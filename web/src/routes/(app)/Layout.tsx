/* @refresh reset */
import React from "react";
import {
  reactiveEffect,
  onMount,
  prop,
  useComponent,
  type Snippet,
} from "$lib/reactivity";
import { goto } from "$lib/router";
import { auth } from "$lib/auth";
import { bootLog } from "$lib/bootLog";
import { recordingsStore } from "$lib/recordings";
import { tagsStore } from "$lib/tags";

type Props = { children: Snippet };
export type AppLayoutHandle = {};
export default function AppLayout(
  __incoming: Props & {
    ref?: React.Ref<AppLayoutHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let children = prop<Snippet>(__props, "children", undefined, false);
    reactiveEffect(() => {
      if (!auth.loading && !auth.user) {
        bootLog(
          "(app) layout: no user after auth settled, redirecting to /login",
        );
        goto("/login");
      }
    });
    onMount(() => {
      bootLog("(app) layout: onMount fired, loading tags + recordings");
      const tagsStart = Date.now();
      tagsStore
        .load()
        .then(() =>
          bootLog(
            `(app) layout: tagsStore.load() done (${Date.now() - tagsStart}ms)`,
          ),
        );
      const recordingsStart = Date.now();
      recordingsStore
        .load()
        .then(() =>
          bootLog(
            `(app) layout: recordingsStore.load() done (${Date.now() - recordingsStart}ms)`,
          ),
        );
    });
    return {
      render: () => <> {auth.user ? <> {children.value()} </> : null}</>,
      exposed: {},
    };
  });
}
