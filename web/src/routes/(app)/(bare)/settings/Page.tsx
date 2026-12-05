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
import {
  USERNAME_CHANGE_COOLDOWN_DAYS,
  USERNAME_HTML_PATTERN,
  validatePassword,
} from "@recoral/shared";
import { goto } from "$lib/router";
import { auth } from "$lib/auth";
import Avatar from "$lib/components/Avatar";
import BackButton from "$lib/components/BackButton";
import Dialog from "$lib/components/Dialog";
import PasswordInput from "$lib/components/PasswordInput";
import PasswordMatchHint from "$lib/components/PasswordMatchHint";
import PasswordStrengthHint from "$lib/components/PasswordStrengthHint";
import { api } from "$lib/api";
import { onboarding } from "$lib/onboarding";
import { readAsDataUrl } from "$lib/file";
export type SettingsPageHandle = {};
export default function SettingsPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<SettingsPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let saving = state(false);
    let error = state("");
    let fileInput = state<HTMLInputElement | undefined>();
    async function onAvatarSelected(event: Event) {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (!file) return;
      error.value = "";
      saving.value = true;
      try {
        const dataUrl = await readAsDataUrl(file);
        await auth.updateAccount({ avatar: dataUrl });
      } catch (err) {
        error.value = (err as Error).message;
      } finally {
        saving.value = false;
      }
    }
    let detailsUsername = state(auth.user?.username ?? "");
    let detailsEmail = state(auth.user?.email ?? "");
    let newPassword = state("");
    let newConfirmPassword = state("");
    let currentPassword = state("");
    let detailsSaving = state(false);
    let detailsError = state("");
    let detailsSuccess = state("");
    let requireStrongPasswords = state(true);
    let requireEmail = state(false);
    let changingPassword = state(false);
    function cancelChangePassword() {
      changingPassword.value = false;
      newPassword.value = "";
      newConfirmPassword.value = "";
    }
    let usernameLockedUntil = derived(() => {
      if (!auth.user?.usernameChangedAt) return null;
      const next = new Date(
        new Date(auth.user!.usernameChangedAt).getTime() +
          USERNAME_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000,
      );
      return next > new Date() ? next : null;
    });
    let deleteDialogOpen = state(false);
    let deletePassword = state("");
    let deleteError = state("");
    let deleting = state(false);
    function openDeleteDialog() {
      deleteDialogOpen.value = true;
      deletePassword.value = "";
      deleteError.value = "";
    }
    async function confirmDeleteAccount() {
      deleteError.value = "";
      deleting.value = true;
      try {
        await auth.deleteAccount(deletePassword.value);
        goto("/login");
      } catch (err) {
        deleteError.value = (err as Error).message;
      } finally {
        deleting.value = false;
      }
    }
    onMount(async () => {
      const res = await api.fetch("/api/settings");
      if (res.ok) {
        const settings = await res.json();
        requireStrongPasswords.value = settings.requireStrongPasswords;
        requireEmail.value = settings.requireEmail;
      }
    });
    let hasChanges = derived(
      () =>
        detailsUsername.value !== auth.user?.username ||
        detailsEmail.value !== (auth.user?.email ?? "") ||
        newPassword.value !== "",
    );
    async function saveAccountDetails(event: SubmitEvent) {
      event.preventDefault();
      detailsError.value = "";
      detailsSuccess.value = "";
      if (!hasChanges.value) return;
      if (requireEmail.value && !detailsEmail.value) {
        detailsError.value = "Email is required";
        return;
      }
      if (newPassword.value !== newConfirmPassword.value) {
        detailsError.value = "Passwords don't match";
        return;
      }
      if (newPassword.value) {
        const check = validatePassword(
          newPassword.value,
          requireStrongPasswords.value,
        );
        if (!check.valid) {
          detailsError.value = check.reason ?? "Invalid password";
          return;
        }
      }
      const updates: {
        username?: string;
        email?: string | null;
        password?: string;
        currentPassword?: string;
      } = { currentPassword: currentPassword.value };
      if (detailsUsername.value !== auth.user?.username)
        updates.username = detailsUsername.value;
      if (detailsEmail.value !== (auth.user?.email ?? ""))
        updates.email = detailsEmail.value || null;
      if (newPassword.value) updates.password = newPassword.value;
      detailsSaving.value = true;
      try {
        await auth.updateAccount(updates);
        newPassword.value = "";
        newConfirmPassword.value = "";
        currentPassword.value = "";
        detailsSuccess.value = "Saved";
      } catch (err) {
        detailsError.value = (err as Error).message;
      } finally {
        detailsSaving.value = false;
      }
    }
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>{"recoral - Settings"}</title>{" "}
          </>{" "}
          <div
            className={["mb-6 flex items-center gap-3"]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <BackButton
              mobileHref={"/account"}
              desktopHref={"/"}
              label={"Back"}
            />{" "}
            <h1
              className={[
                "text-lg font-semibold text-gray-900 dark:text-gray-100",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {"Account settings"}
            </h1>{" "}
          </div>{" "}
          <Presence
            present={Boolean(auth.user)}
            render={() => (
              <>
                {" "}
                <div
                  className={["card mb-6 flex flex-col items-center gap-4 p-8"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <div className={["relative"].filter(Boolean).join(" ")}>
                    {" "}
                    <Avatar
                      name={auth.user!.username}
                      avatar={auth.user!.avatar}
                      size={"size-20"}
                    />{" "}
                    <button
                      aria-label={"Change profile picture"}
                      disabled={saving.value}
                      className={[
                        "absolute right-0 bottom-0 flex size-7 items-center justify-center rounded-full bg-white text-gray-600 shadow ring-1 ring-gray-200 transition hover:text-accent-600 disabled:opacity-60 dark:bg-neutral-800 dark:text-gray-300 dark:ring-white/10",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(() => fileInput.value?.click())}
                    >
                      {" "}
                      <svg
                        viewBox={"0 0 24 24"}
                        fill={"none"}
                        stroke={"currentColor"}
                        strokeWidth={"1.8"}
                        className={["size-3.5"].filter(Boolean).join(" ")}
                      >
                        {" "}
                        <path
                          strokeLinecap={"round"}
                          strokeLinejoin={"round"}
                          d={"M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"}
                        ></path>{" "}
                      </svg>{" "}
                    </button>{" "}
                    <Input
                      type={"file"}
                      accept={"image/*"}
                      className={["hidden"].filter(Boolean).join(" ")}
                      ref={__scope.ref(6232, (__el) => {
                        fileInput.value = __el ?? undefined;
                      })}
                      onNativeChange={eventHandler(onAvatarSelected)}
                    />{" "}
                  </div>{" "}
                  <span
                    className={[
                      "text-sm font-medium text-gray-900 dark:text-gray-100",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {auth.user!.username}
                  </span>{" "}
                  {auth.user!.email ? (
                    <>
                      {" "}
                      <span
                        className={[
                          "-mt-3 text-sm text-gray-500 dark:text-gray-400",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {auth.user!.email}
                      </span>{" "}
                    </>
                  ) : null}{" "}
                  {saving.value ? (
                    <>
                      {" "}
                      <p
                        className={["text-xs text-gray-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {"Uploading…"}
                      </p>{" "}
                    </>
                  ) : null}{" "}
                  {error.value ? (
                    <>
                      {" "}
                      <p
                        className={["text-sm text-red-600 dark:text-red-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {error.value}
                      </p>{" "}
                    </>
                  ) : null}{" "}
                </div>{" "}
                {onboarding.isOffline ? null : (
                <>
                <div className={["card p-6"].filter(Boolean).join(" ")}>
                  {" "}
                  <h2
                    className={[
                      "mb-1 text-sm font-semibold text-gray-900 dark:text-gray-100",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {"Account details"}
                  </h2>{" "}
                  <p
                    className={["mb-5 text-sm text-gray-500 dark:text-gray-400"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {
                      " Changing your username, email, or password requires your current password. "
                    }
                  </p>{" "}
                  <form
                    className={["flex flex-col gap-4"]
                      .filter(Boolean)
                      .join(" ")}
                    onSubmit={eventHandler(saveAccountDetails)}
                  >
                    {" "}
                    <label
                      className={["flex flex-col gap-1.5"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <span
                        className={["form-label"].filter(Boolean).join(" ")}
                      >
                        {"Username"}
                      </span>{" "}
                      <Input
                        value={detailsUsername.value}
                        minLength={3}
                        maxLength={32}
                        pattern={USERNAME_HTML_PATTERN}
                        autoComplete={"username"}
                        disabled={!!usernameLockedUntil.value}
                        className={["form-input"].filter(Boolean).join(" ")}
                        onChange={eventHandler((event: any) => {
                          detailsUsername.value = event.currentTarget.value;
                        })}
                      />{" "}
                      {usernameLockedUntil.value ? (
                        <>
                          {" "}
                          <p
                            className={["text-xs text-gray-400"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" You can change your username again on "}
                            {usernameLockedUntil.value.toLocaleDateString()}
                            {". "}
                          </p>{" "}
                        </>
                      ) : null}{" "}
                    </label>{" "}
                    <label
                      className={["flex flex-col gap-1.5"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <span
                        className={["form-label"].filter(Boolean).join(" ")}
                      >
                        {" Email "}
                        {!requireEmail.value ? (
                          <>
                            <span
                              className={["text-gray-400"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {"(optional)"}
                            </span>
                          </>
                        ) : null}{" "}
                      </span>{" "}
                      <Input
                        type={"email"}
                        value={detailsEmail.value}
                        required={requireEmail.value}
                        autoComplete={"email"}
                        className={["form-input"].filter(Boolean).join(" ")}
                        onChange={eventHandler((event: any) => {
                          detailsEmail.value = event.currentTarget.value;
                        })}
                      />{" "}
                    </label>{" "}
                    <div
                      className={[
                        "flex flex-col gap-4 border-t border-gray-100 pt-4 dark:border-white/10",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <Presence
                        present={Boolean(!changingPassword.value)}
                        render={() => (
                          <>
                            {" "}
                            <button
                              type={"button"}
                              className={[
                                "self-start text-sm font-medium text-accent-600 hover:underline dark:text-accent-400",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              onClick={eventHandler(
                                () => (changingPassword.value = true),
                              )}
                            >
                              {" Change password "}
                            </button>{" "}
                          </>
                        )}
                      />
                      <Presence
                        present={!!changingPassword.value}
                        render={() => (
                          <>
                            {" "}
                            <Transition
                              kind="slide"
                              options={{ duration: 200 }}
                            >
                              <div
                                className={["flex flex-col gap-4"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {" "}
                                <label
                                  className={["flex flex-col gap-1.5"]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {" "}
                                  <span
                                    className={["form-label"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {"New password"}
                                  </span>{" "}
                                  <PasswordInput
                                    value={newPassword.value}
                                    onValueChange={(__value) => {
                                      newPassword.value = __value;
                                    }}
                                    minlength={8}
                                    autocomplete={"new-password"}
                                  />{" "}
                                  <PasswordStrengthHint
                                    password={newPassword.value}
                                    requireStrong={requireStrongPasswords.value}
                                  />{" "}
                                </label>{" "}
                                <label
                                  className={["flex flex-col gap-1.5"]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {" "}
                                  <span
                                    className={["form-label"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {"Confirm new password"}
                                  </span>{" "}
                                  <PasswordInput
                                    value={newConfirmPassword.value}
                                    onValueChange={(__value) => {
                                      newConfirmPassword.value = __value;
                                    }}
                                    minlength={8}
                                    autocomplete={"new-password"}
                                  />{" "}
                                  <PasswordMatchHint
                                    password={newPassword.value}
                                    confirm={newConfirmPassword.value}
                                  />{" "}
                                </label>{" "}
                                <button
                                  type={"button"}
                                  className={[
                                    "self-start text-sm text-gray-400 hover:underline",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                  onClick={eventHandler(cancelChangePassword)}
                                >
                                  {" Cancel password change "}
                                </button>{" "}
                              </div>
                            </Transition>{" "}
                          </>
                        )}
                      />{" "}
                    </div>{" "}
                    <label
                      className={[
                        "flex flex-col gap-1.5 border-t border-gray-100 pt-4 dark:border-white/10",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <span
                        className={["form-label"].filter(Boolean).join(" ")}
                      >
                        {"Current password"}
                      </span>{" "}
                      <PasswordInput
                        value={currentPassword.value}
                        onValueChange={(__value) => {
                          currentPassword.value = __value;
                        }}
                        autocomplete={"current-password"}
                      />{" "}
                    </label>{" "}
                    {detailsError.value ? (
                      <>
                        {" "}
                        <p
                          className={["text-sm text-red-600 dark:text-red-400"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {detailsError.value}
                        </p>{" "}
                      </>
                    ) : null}{" "}
                    {detailsSuccess.value ? (
                      <>
                        {" "}
                        <p
                          className={[
                            "text-sm text-green-600 dark:text-green-400",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {detailsSuccess.value}
                        </p>{" "}
                      </>
                    ) : null}{" "}
                    <button
                      type={"submit"}
                      disabled={
                        detailsSaving.value ||
                        !hasChanges.value ||
                        !currentPassword.value
                      }
                      className={[
                        "self-start rounded-full bg-accent-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent-600 disabled:opacity-60",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      {detailsSaving.value ? "Saving…" : "Save changes"}{" "}
                    </button>{" "}
                  </form>{" "}
                </div>{" "}
                <div
                  className={[
                    "card mt-6 border-red-200 p-6 dark:border-red-500/20",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <h2
                    className={[
                      "mb-1 text-sm font-semibold text-red-600 dark:text-red-400",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {"Danger zone"}
                  </h2>{" "}
                  <p
                    className={["mb-4 text-sm text-gray-500 dark:text-gray-400"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {
                      " Permanently deletes your account, every recording, and every tag. There's no undoing this. "
                    }
                  </p>{" "}
                  <button
                    className={[
                      "rounded-full border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-50 dark:border-red-500/30 dark:text-red-400 dark:hover:bg-red-500/10",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(openDeleteDialog)}
                  >
                    {" Delete account "}
                  </button>{" "}
                </div>{" "}
                </>
                )}
              </>
            )}
          />{" "}
          {deleteDialogOpen.value ? (
            <>
              {" "}
              <Dialog
                onclose={() => (deleteDialogOpen.value = false)}
                centered={true}
                maxWidth={"max-w-sm"}
                children={() => (
                  <>
                    {" "}
                    <div
                      className={["flex flex-col gap-4 text-left"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <h3
                        className={[
                          "text-sm font-semibold text-gray-900 dark:text-gray-100",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {"Delete your account?"}
                      </h3>{" "}
                      <p
                        className={["text-sm text-gray-500 dark:text-gray-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {
                          " This permanently deletes your account, every recording, and every tag. There's no undoing this. Enter your password to confirm. "
                        }
                      </p>{" "}
                      <PasswordInput
                        placeholder={"Current password"}
                        value={deletePassword.value}
                        onValueChange={(__value) => {
                          deletePassword.value = __value;
                        }}
                        autocomplete={"current-password"}
                      />{" "}
                      {deleteError.value ? (
                        <>
                          {" "}
                          <p
                            className={[
                              "text-sm text-red-600 dark:text-red-400",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {deleteError.value}
                          </p>{" "}
                        </>
                      ) : null}{" "}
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
                          onClick={eventHandler(
                            () => (deleteDialogOpen.value = false),
                          )}
                        >
                          {" Cancel "}
                        </button>{" "}
                        <button
                          disabled={deleting.value || !deletePassword.value}
                          className={[
                            "rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-60",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          onClick={eventHandler(confirmDeleteAccount)}
                        >
                          {" "}
                          {deleting.value ? "Deleting…" : "Delete account"}{" "}
                        </button>{" "}
                      </div>{" "}
                    </div>{" "}
                  </>
                )}
              />{" "}
            </>
          ) : null}
        </>
      ),
      exposed: {},
    };
  });
}
