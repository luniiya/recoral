/* @refresh reset */
import React from "react";
import {
  state,
  derived,
  prop,
  useComponent,
  eventHandler,
  Transition,
  Presence,
  textValue,
  Input,
} from "$lib/reactivity";
import type { AdminUserSummary, Settings } from "@recoral/shared";
import { validatePassword } from "@recoral/shared";
import Avatar from "./Avatar";
import OverflowMenu from "./OverflowMenu";
import PasswordInput from "./PasswordInput";
import PasswordMatchHint from "./PasswordMatchHint";
import PasswordStrengthHint from "./PasswordStrengthHint";
import StatCard from "./StatCard";
import Toggle from "./Toggle";
interface Props {
  user: AdminUserSummary;
  settings: Settings;
  isSelf: boolean;
  error: string;
  onPatch: (updates: {
    isAdmin?: boolean;
    storageLimitMb?: number | null;
    password?: string;
  }) => Promise<boolean>;
  onDeleteRequest: () => void;
}
export type UserDetailHandle = {};
export default function UserDetail(
  __incoming: Props & {
    ref?: React.Ref<UserDetailHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let user = prop<Props["user"]>(__props, "user", undefined, false),
      settings = prop<Props["settings"]>(__props, "settings", undefined, false),
      isSelf = prop<Props["isSelf"]>(__props, "isSelf", undefined, false),
      error = prop<Props["error"]>(__props, "error", undefined, false),
      onPatch = prop<Props["onPatch"]>(__props, "onPatch", undefined, false),
      onDeleteRequest = prop<Props["onDeleteRequest"]>(
        __props,
        "onDeleteRequest",
        undefined,
        false,
      );
    let usedGb = derived(() => user.value.storageUsedBytes / 1024 ** 3);
    let effectiveLimitMb = derived(
      () => user.value.storageLimitMb ?? settings.value.serverStorageLimitMb,
    );
    let limitGb = derived(() =>
      effectiveLimitMb.value !== null ? effectiveLimitMb.value / 1024 : null,
    );
    let usedPercent = derived(() =>
      limitGb.value !== null && limitGb.value > 0
        ? Math.min(100, (usedGb.value / limitGb.value) * 100)
        : 0,
    );
    let changingPassword = state(false);
    let resetPassword = state("");
    let resetConfirmPassword = state("");
    let resetPasswordError = state("");
    let resettingPassword = state(false);
    function cancelChangePassword() {
      changingPassword.value = false;
      resetPassword.value = "";
      resetConfirmPassword.value = "";
      resetPasswordError.value = "";
    }
    async function submitResetPassword() {
      resetPasswordError.value = "";
      if (resetPassword.value !== resetConfirmPassword.value) {
        resetPasswordError.value = "Passwords don't match";
        return;
      }
      const check = validatePassword(
        resetPassword.value,
        settings.value.requireStrongPasswords,
      );
      if (!check.valid) {
        resetPasswordError.value = check.reason ?? "Invalid password";
        return;
      }
      resettingPassword.value = true;
      try {
        const ok = await onPatch.value({ password: resetPassword.value });
        if (ok) cancelChangePassword();
        else resetPasswordError.value = error.value;
      } finally {
        resettingPassword.value = false;
      }
    }
    return {
      render: () => (
        <>
          {" "}
          <div
            className={["flex flex-col gap-5 text-left"]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <div
              className={["flex items-center justify-end"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <OverflowMenu
                label={`More options for ${user.value.username}`}
                menu={(close) => (
                  <>
                    {" "}
                    <button
                      className={[
                        "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 transition hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/5",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(() => {
                        close();
                        changingPassword.value = true;
                      })}
                    >
                      {" "}
                      <svg
                        viewBox={"0 0 24 24"}
                        fill={"none"}
                        stroke={"currentColor"}
                        strokeWidth={"1.8"}
                        className={["size-4 shrink-0"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <path
                          strokeLinecap={"round"}
                          strokeLinejoin={"round"}
                          d={
                            "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94Z"
                          }
                        ></path>{" "}
                      </svg>
                      {" Change password "}
                    </button>{" "}
                    {!isSelf.value ? (
                      <>
                        {" "}
                        <button
                          className={[
                            "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          onClick={eventHandler(() => {
                            close();
                            onDeleteRequest.value();
                          })}
                        >
                          {" "}
                          <svg
                            viewBox={"0 0 24 24"}
                            fill={"none"}
                            stroke={"currentColor"}
                            strokeWidth={"1.8"}
                            className={["size-4 shrink-0"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <path
                              strokeLinecap={"round"}
                              strokeLinejoin={"round"}
                              d={
                                "M6 6.5h12M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M7.5 6.5 8 19a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1l.5-12.5"
                              }
                            ></path>{" "}
                          </svg>
                          {" Delete account "}
                        </button>{" "}
                      </>
                    ) : null}{" "}
                  </>
                )}
              />{" "}
            </div>{" "}
            <div>
              {" "}
              <div
                className={["mb-6 flex flex-col items-center gap-2 text-center"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <Avatar
                  name={user.value.username}
                  avatar={user.value.avatar}
                  size={"size-16"}
                />{" "}
                <div>
                  {" "}
                  <p
                    className={[
                      "text-base font-semibold text-gray-900 dark:text-gray-100",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    {user.value.username}{" "}
                    {isSelf.value ? (
                      <>
                        <span
                          className={["ml-1 text-sm font-normal text-gray-400"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {"(you)"}
                        </span>
                      </>
                    ) : null}{" "}
                  </p>{" "}
                  {user.value.email ? (
                    <>
                      {" "}
                      <p
                        className={["text-sm text-gray-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {user.value.email}
                      </p>{" "}
                    </>
                  ) : null}{" "}
                </div>{" "}
                {user.value.isAdmin ? (
                  <>
                    {" "}
                    <span
                      className={[
                        "rounded-full bg-accent-50 px-3 py-1 text-xs font-medium text-accent-700 dark:bg-accent-500/15 dark:text-accent-400",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" Admin "}
                    </span>{" "}
                  </>
                ) : null}{" "}
              </div>{" "}
              <div
                className={["mb-6 grid grid-cols-2 gap-3"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <StatCard
                  value={user.value.recordingCount}
                  label={
                    user.value.recordingCount === 1 ? "Recording" : "Recordings"
                  }
                />{" "}
                <StatCard
                  value={textValue(usedGb.value.toFixed(1)) + " GB"}
                  label={"Storage used"}
                />{" "}
              </div>{" "}
              <div
                className={["card mb-4 flex flex-col gap-3 p-4"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <div>
                  {" "}
                  <p
                    className={["text-sm text-gray-900 dark:text-gray-100"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {"Storage"}
                  </p>{" "}
                  <p
                    className={["text-xs text-gray-400"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    {limitGb.value !== null ? (
                      <>
                        {" "}
                        {usedGb.value.toFixed(1)}
                        {" GB of "}
                        {limitGb.value.toFixed(1)}
                        {" GB used "}
                      </>
                    ) : (
                      <>
                        {" "}
                        {usedGb.value.toFixed(1)}
                        {" GB used, unlimited "}
                      </>
                    )}{" "}
                  </p>{" "}
                </div>{" "}
                <div
                  className={[
                    "h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-white/10",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <div
                    className={["h-full rounded-full bg-accent-500"]
                      .filter(Boolean)
                      .join(" ")}
                    style={
                      {
                        width: textValue(usedPercent.value) + "%",
                      } as React.CSSProperties
                    }
                  ></div>{" "}
                </div>{" "}
                <label
                  className={[
                    "mt-1 flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" Storage limit "}
                  <Input
                    type={"number"}
                    min={"0"}
                    placeholder={"Shared pool"}
                    value={user.value.storageLimitMb ?? ""}
                    className={[
                      "w-24 rounded-lg bg-gray-100 px-2 py-1 text-sm text-gray-900 outline-none focus:ring-2 focus:ring-accent-500 dark:bg-white/5 dark:text-gray-100",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onNativeChange={eventHandler((e) => {
                      const raw = e.currentTarget.value.trim();
                      onPatch.value({
                        storageLimitMb: raw === "" ? null : Number(raw),
                      });
                    })}
                  />
                  {" MB "}
                </label>{" "}
              </div>{" "}
              <div
                className={["card flex items-center justify-between gap-4 p-4"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <div>
                  {" "}
                  <p
                    className={["text-sm text-gray-900 dark:text-gray-100"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {"Admin access"}
                  </p>{" "}
                  <p
                    className={["text-xs text-gray-400"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {"Can manage users and server settings."}
                  </p>{" "}
                </div>{" "}
                <Toggle
                  checked={user.value.isAdmin}
                  disabled={isSelf.value}
                  onchange={(checked) => onPatch.value({ isAdmin: checked })}
                  label={`Admin access for ${user.value.username}`}
                />{" "}
              </div>{" "}
              <p
                className={["mt-4 text-xs text-gray-400"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {"Joined "}
                {new Date(user.value.createdAt).toLocaleDateString()}
              </p>{" "}
              {error.value && !changingPassword.value ? (
                <>
                  {" "}
                  <p
                    className={["mt-3 text-sm text-red-600 dark:text-red-400"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {error.value}
                  </p>{" "}
                </>
              ) : null}{" "}
              <Presence
                present={Boolean(changingPassword.value)}
                render={() => (
                  <>
                    {" "}
                    <Transition kind="slide" options={{ duration: 200 }}>
                      <div
                        className={["card mt-6 flex flex-col gap-3 p-4"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <p
                          className={[
                            "text-sm font-semibold text-gray-900 dark:text-gray-100",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {"Change password"}
                        </p>{" "}
                        <PasswordInput
                          placeholder={"New password"}
                          value={resetPassword.value}
                          onValueChange={(__value) => {
                            resetPassword.value = __value;
                          }}
                          minlength={8}
                        />{" "}
                        <PasswordInput
                          placeholder={"Confirm new password"}
                          value={resetConfirmPassword.value}
                          onValueChange={(__value) => {
                            resetConfirmPassword.value = __value;
                          }}
                          minlength={8}
                        />{" "}
                        <PasswordStrengthHint
                          password={resetPassword.value}
                          requireStrong={settings.value.requireStrongPasswords}
                        />{" "}
                        <PasswordMatchHint
                          password={resetPassword.value}
                          confirm={resetConfirmPassword.value}
                        />{" "}
                        {resetPasswordError.value ? (
                          <>
                            {" "}
                            <p
                              className={[
                                "text-sm text-red-600 dark:text-red-400",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {resetPasswordError.value}
                            </p>{" "}
                          </>
                        ) : null}{" "}
                        <div
                          className={["flex items-center gap-2"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <button
                            disabled={
                              resettingPassword.value || !resetPassword.value
                            }
                            className={[
                              "rounded-full bg-accent-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent-600 disabled:opacity-60",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            onClick={eventHandler(submitResetPassword)}
                          >
                            {" "}
                            {resettingPassword.value
                              ? "Setting…"
                              : "Set password"}{" "}
                          </button>{" "}
                          <button
                            type={"button"}
                            className={[
                              "rounded-full px-4 py-2 text-sm text-gray-500 transition hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            onClick={eventHandler(cancelChangePassword)}
                          >
                            {" Cancel "}
                          </button>{" "}
                        </div>{" "}
                      </div>
                    </Transition>{" "}
                  </>
                )}
              />{" "}
            </div>{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
