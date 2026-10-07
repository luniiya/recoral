/* @refresh reset */
import React from "react";
import {
  state,
  derived,
  onMount,
  useComponent,
  eventHandler,
  Transition,
  Presence,
  Input,
} from "$lib/reactivity";
import type { AdminUserSummary, Settings } from "@recoral/shared";
import { USERNAME_HTML_PATTERN, validatePassword } from "@recoral/shared";
import { auth } from "$lib/auth";
import Avatar from "$lib/components/Avatar";
import Dialog from "$lib/components/Dialog";
import PasswordInput from "$lib/components/PasswordInput";
import PasswordMatchHint from "$lib/components/PasswordMatchHint";
import PasswordStrengthHint from "$lib/components/PasswordStrengthHint";
import Toggle from "$lib/components/Toggle";
import UserDetail from "$lib/components/UserDetail";
import { api } from "$lib/api";
export type AdminUsersPageHandle = {};
export default function AdminUsersPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<AdminUsersPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let users = state<AdminUserSummary[]>([]);
    let settings = state<Settings | null>(null);
    let loading = state(true);
    let usersError = state("");
    let selectedUserId = state<string | null>(null);
    let selectedUser = derived(
      () => users.value.find((u) => u.id === selectedUserId.value) ?? null,
    );
    let userSearch = state("");
    let visibleUsers = derived(() => {
      const query = userSearch.value.trim().toLowerCase();
      if (!query) return users.value;
      return users.value.filter(
        (u) =>
          u.username.toLowerCase().includes(query) ||
          (u.email ?? "").toLowerCase().includes(query),
      );
    });
    let showCreateUser = state(false);
    let newUsername = state("");
    let newEmail = state("");
    let newPassword = state("");
    let newConfirmPassword = state("");
    let newIsAdmin = state(false);
    let creatingUser = state(false);
    let createUserError = state("");
    let deleteTarget = state<AdminUserSummary | null>(null);
    let deleting = state(false);
    onMount(async () => {
      const [usersRes, settingsRes] = await Promise.all([
        api.fetch("/api/admin/users", { credentials: "include" }),
        api.fetch("/api/settings"),
      ]);
      if (usersRes.ok) users.value = await usersRes.json();
      if (settingsRes.ok) settings.value = await settingsRes.json();
      loading.value = false;
    });
    async function patchUser(
      id: string,
      updates: {
        isAdmin?: boolean;
        storageLimitMb?: number | null;
        password?: string;
      },
    ) {
      usersError.value = "";
      const res = await api.fetch(`/api/admin/users/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(updates),
      });
      const body = await res.json();
      if (!res.ok) {
        usersError.value = body.error ?? "Something went wrong";
        return false;
      }
      users.value = users.value.map((u) =>
        u.id === id ? { ...u, ...body } : u,
      );
      return true;
    }
    async function createUser() {
      createUserError.value = "";
      if ((settings.value?.requireEmail ?? false) && !newEmail.value) {
        createUserError.value = "Email is required";
        return;
      }
      if (newPassword.value !== newConfirmPassword.value) {
        createUserError.value = "Passwords don't match";
        return;
      }
      const check = validatePassword(
        newPassword.value,
        settings.value?.requireStrongPasswords ?? true,
      );
      if (!check.valid) {
        createUserError.value = check.reason ?? "Invalid password";
        return;
      }
      creatingUser.value = true;
      try {
        const res = await api.fetch("/api/admin/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            username: newUsername.value,
            email: newEmail.value || undefined,
            password: newPassword.value,
            isAdmin: newIsAdmin.value,
          }),
        });
        const body = await res.json();
        if (!res.ok) {
          createUserError.value = body.error ?? "Something went wrong";
          return;
        }
        users.value = [
          ...users.value,
          { ...body, recordingCount: 0, storageUsedBytes: 0 },
        ];
        showCreateUser.value = false;
        newUsername.value = "";
        newEmail.value = "";
        newPassword.value = "";
        newConfirmPassword.value = "";
        newIsAdmin.value = false;
      } finally {
        creatingUser.value = false;
      }
    }
    async function confirmDelete() {
      if (!deleteTarget.value) return;
      deleting.value = true;
      try {
        const res = await api.fetch(
          `/api/admin/users/${deleteTarget.value.id}`,
          {
            method: "DELETE",
            credentials: "include",
          },
        );
        if (res.ok || res.status === 204) {
          users.value = users.value.filter(
            (u) => u.id !== deleteTarget.value?.id,
          );
          if (selectedUserId.value === deleteTarget.value.id)
            selectedUserId.value = null;
          deleteTarget.value = null;
        } else {
          const body = await res.json().catch(() => ({}));
          usersError.value = body.error ?? "Something went wrong";
        }
      } finally {
        deleting.value = false;
      }
    }
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>{"recoral - Users"}</title>{" "}
          </>{" "}
          <div
            className={[
              "mx-auto h-full w-full max-w-xl overflow-y-auto px-6 py-6 pb-24 md:py-10 md:pb-10",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <Presence
              present={Boolean(!loading.value)}
              render={() => (
                <>
                  {" "}
                  <div
                    className={["mb-4 flex items-center justify-between"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <h2
                      className={[
                        "text-sm font-semibold text-gray-900 dark:text-gray-100",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" Users "}
                      <span
                        className={["text-gray-400"].filter(Boolean).join(" ")}
                      >
                        {"("}
                        {users.value.length}
                        {")"}
                      </span>{" "}
                    </h2>{" "}
                    <button
                      className={[
                        "rounded-full bg-accent-500 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-accent-600",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(
                        () => (showCreateUser.value = !showCreateUser.value),
                      )}
                    >
                      {" "}
                      {showCreateUser.value ? "Cancel" : "Create user"}{" "}
                    </button>{" "}
                  </div>{" "}
                  <Presence
                    present={Boolean(showCreateUser.value)}
                    render={() => (
                      <>
                        {" "}
                        <Transition kind="slide" options={{ duration: 200 }}>
                          <div
                            className={[
                              "mb-5 flex flex-col gap-3 rounded-xl bg-gray-50 p-4 dark:bg-white/5",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <div
                              className={["flex flex-wrap gap-2"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {" "}
                              <Input
                                type={"text"}
                                placeholder={"Username"}
                                value={newUsername.value}
                                minLength={3}
                                maxLength={32}
                                pattern={USERNAME_HTML_PATTERN}
                                className={[
                                  "min-w-0 flex-1 rounded-lg bg-white px-3 py-2 text-sm text-gray-900 outline-none ring-1 ring-gray-200 focus:ring-2 focus:ring-accent-500 dark:bg-neutral-800 dark:text-gray-100 dark:ring-white/10",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                                onChange={eventHandler((event: any) => {
                                  newUsername.value = event.currentTarget.value;
                                })}
                              />{" "}
                              <Input
                                type={"email"}
                                placeholder={
                                  (settings.value?.requireEmail ?? false)
                                    ? "Email"
                                    : "Email (optional)"
                                }
                                value={newEmail.value}
                                required={settings.value?.requireEmail ?? false}
                                className={[
                                  "min-w-0 flex-1 rounded-lg bg-white px-3 py-2 text-sm text-gray-900 outline-none ring-1 ring-gray-200 focus:ring-2 focus:ring-accent-500 dark:bg-neutral-800 dark:text-gray-100 dark:ring-white/10",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                                onChange={eventHandler((event: any) => {
                                  newEmail.value = event.currentTarget.value;
                                })}
                              />{" "}
                              <PasswordInput
                                placeholder={"Password"}
                                value={newPassword.value}
                                onValueChange={(__value) => {
                                  newPassword.value = __value;
                                }}
                                minlength={8}
                                class={"min-w-0 flex-1"}
                                inputClass={
                                  "w-full rounded-lg bg-white px-3 py-2 text-sm text-gray-900 outline-none ring-1 ring-gray-200 focus:ring-2 focus:ring-accent-500 dark:bg-neutral-800 dark:text-gray-100 dark:ring-white/10"
                                }
                              />{" "}
                              <PasswordInput
                                placeholder={"Confirm password"}
                                value={newConfirmPassword.value}
                                onValueChange={(__value) => {
                                  newConfirmPassword.value = __value;
                                }}
                                minlength={8}
                                class={"min-w-0 flex-1"}
                                inputClass={
                                  "w-full rounded-lg bg-white px-3 py-2 text-sm text-gray-900 outline-none ring-1 ring-gray-200 focus:ring-2 focus:ring-accent-500 dark:bg-neutral-800 dark:text-gray-100 dark:ring-white/10"
                                }
                              />{" "}
                            </div>{" "}
                            <PasswordStrengthHint
                              password={newPassword.value}
                              requireStrong={
                                settings.value?.requireStrongPasswords ?? true
                              }
                            />{" "}
                            <PasswordMatchHint
                              password={newPassword.value}
                              confirm={newConfirmPassword.value}
                            />{" "}
                            <label
                              className={[
                                "flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {" "}
                              <Toggle
                                checked={newIsAdmin.value}
                                onchange={(checked) =>
                                  (newIsAdmin.value = checked)
                                }
                                label={"Make admin"}
                              />
                              {" Make admin "}
                            </label>{" "}
                            {createUserError.value ? (
                              <>
                                {" "}
                                <p
                                  className={[
                                    "text-sm text-red-600 dark:text-red-400",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {createUserError.value}
                                </p>{" "}
                              </>
                            ) : null}{" "}
                            <button
                              disabled={
                                creatingUser.value ||
                                !newUsername.value ||
                                !newPassword.value ||
                                ((settings.value?.requireEmail ?? false) &&
                                  !newEmail.value)
                              }
                              className={[
                                "self-start rounded-full bg-accent-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent-600 disabled:opacity-60",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              onClick={eventHandler(createUser)}
                            >
                              {" "}
                              {creatingUser.value
                                ? "Creating…"
                                : "Create account"}{" "}
                            </button>{" "}
                          </div>
                        </Transition>{" "}
                      </>
                    )}
                  />{" "}
                  {usersError.value && !selectedUser.value ? (
                    <>
                      {" "}
                      <p
                        className={[
                          "mb-3 text-sm text-red-600 dark:text-red-400",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {usersError.value}
                      </p>{" "}
                    </>
                  ) : null}{" "}
                  {users.value.length > 5 ? (
                    <>
                      {" "}
                      <Input
                        type={"search"}
                        placeholder={"Search users"}
                        value={userSearch.value}
                        className={[
                          "mb-3 w-full rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-900 outline-none focus:ring-2 focus:ring-accent-500 dark:bg-white/5 dark:text-gray-100",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        onChange={eventHandler((event: any) => {
                          userSearch.value = event.currentTarget.value;
                        })}
                      />{" "}
                    </>
                  ) : null}{" "}
                  {userSearch.value.trim() &&
                  visibleUsers.value.length === 0 ? (
                    <>
                      {" "}
                      <p
                        className={["py-4 text-center text-sm text-gray-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {'No users match "'}
                        {userSearch.value.trim()}
                        {'".'}
                      </p>{" "}
                    </>
                  ) : null}{" "}
                  <ul
                    className={["flex flex-col gap-1"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    {visibleUsers.value.map((user, __index) => (
                      <React.Fragment key={user.id}>
                        {
                          <>
                            {" "}
                            <li>
                              {" "}
                              <button
                                className={[
                                  "flex w-full items-center gap-3 rounded-lg p-2 text-left transition hover:bg-gray-100 dark:hover:bg-white/5",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                                onClick={eventHandler(
                                  () => (selectedUserId.value = user.id),
                                )}
                              >
                                {" "}
                                <Avatar
                                  name={user.username}
                                  avatar={user.avatar}
                                />{" "}
                                <p
                                  className={[
                                    "flex min-w-0 flex-1 items-center gap-1.5 truncate text-sm text-gray-900 dark:text-gray-100",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {" "}
                                  {user.username}{" "}
                                  {user.id === auth.user?.id ? (
                                    <>
                                      <span
                                        className={["text-gray-400"]
                                          .filter(Boolean)
                                          .join(" ")}
                                      >
                                        {"(you)"}
                                      </span>
                                    </>
                                  ) : null}{" "}
                                  {user.isAdmin ? (
                                    <>
                                      {" "}
                                      <span
                                        className={[
                                          "rounded-full bg-accent-50 px-1.5 py-0.5 text-[10px] font-medium text-accent-700 dark:bg-accent-500/15 dark:text-accent-400",
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                      >
                                        {" Admin "}
                                      </span>{" "}
                                    </>
                                  ) : null}{" "}
                                </p>{" "}
                                <p
                                  className={[
                                    "hidden min-w-0 flex-1 truncate text-xs text-gray-400 sm:block",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {" "}
                                  {user.email ?? "—"}{" "}
                                </p>{" "}
                                <p
                                  className={[
                                    "shrink-0 text-xs text-gray-400 tabular-nums",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {" "}
                                  {(user.storageUsedBytes / 1024 ** 3).toFixed(
                                    1,
                                  )}
                                  {" GB "}
                                </p>{" "}
                              </button>{" "}
                            </li>{" "}
                          </>
                        }
                      </React.Fragment>
                    ))}{" "}
                  </ul>{" "}
                </>
              )}
            />{" "}
          </div>{" "}
          {selectedUser.value && settings.value ? (
            <>
              {" "}
              <Dialog
                onclose={() => (selectedUserId.value = null)}
                centered={true}
                maxWidth={"max-w-md"}
                children={() => (
                  <>
                    {" "}
                    <UserDetail
                      user={selectedUser.value!}
                      settings={settings.value!}
                      isSelf={selectedUser.value!.id === auth.user?.id}
                      error={usersError.value}
                      onPatch={(updates) =>
                        patchUser(selectedUser.value!.id, updates)
                      }
                      onDeleteRequest={() => {
                        selectedUserId.value = null;
                        deleteTarget.value = selectedUser.value;
                      }}
                    />{" "}
                  </>
                )}
              />{" "}
            </>
          ) : null}{" "}
          {deleteTarget.value ? (
            <>
              {" "}
              <div
                className={[
                  "fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <div
                  className={["card w-full max-w-sm p-6"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <h3
                    className={[
                      "mb-2 text-sm font-semibold text-gray-900 dark:text-gray-100",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {"Delete "}
                    {deleteTarget.value.username}
                    {"?"}
                  </h3>{" "}
                  <p
                    className={["mb-6 text-sm text-gray-500 dark:text-gray-400"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {
                      " This permanently deletes their account, every recording, and every tag. There's no undoing this. "
                    }
                  </p>{" "}
                  <div
                    className={["flex justify-end gap-2"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <button
                      disabled={deleting.value}
                      className={[
                        "rounded-full px-4 py-2 text-sm font-medium text-gray-600 ring-1 ring-gray-200 transition hover:bg-gray-100 dark:text-gray-300 dark:ring-white/10 dark:hover:bg-white/5",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(() => (deleteTarget.value = null))}
                    >
                      {" Cancel "}
                    </button>{" "}
                    <button
                      disabled={deleting.value}
                      className={[
                        "rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-60",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(confirmDelete)}
                    >
                      {" "}
                      {deleting.value ? "Deleting…" : "Delete account"}{" "}
                    </button>{" "}
                  </div>{" "}
                </div>{" "}
              </div>{" "}
            </>
          ) : null}
        </>
      ),
      exposed: {},
    };
  });
}
