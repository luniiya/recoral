/* @refresh reset */
import React from "react";
import {
  state,
  reactiveEffect,
  onMount,
  useComponent,
  eventHandler,
  Input,
} from "$lib/reactivity";
import type { Settings } from "@recoral/shared";
import { USERNAME_HTML_PATTERN, validatePassword } from "@recoral/shared";
import { goto } from "$lib/router";
import {
  applyAccentHue,
  cacheAccentHue,
  readCachedAccentHue,
} from "$lib/accent";
import { api } from "$lib/api";
import { auth } from "$lib/auth";
import ColorPicker from "$lib/components/ColorPicker";
import LogoWordmark from "$lib/components/LogoWordmark";
import PasswordInput from "$lib/components/PasswordInput";
import PasswordMatchHint from "$lib/components/PasswordMatchHint";
import PasswordStrengthHint from "$lib/components/PasswordStrengthHint";
import ThemeToggle from "$lib/components/ThemeToggle";
import { onboarding } from "$lib/onboarding";
import { mobileBack } from "$lib/mobileBack";
import { isNativePlatform } from "$lib/platform";
import { themeStore } from "$lib/theme";
export type LoginPageHandle = {};
export default function LoginPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<LoginPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let mode = state<"login" | "register">("login");
    let identifier = state("");
    let username = state("");
    let email = state("");
    let password = state("");
    let confirmPassword = state("");
    let serverUrl = state(api.baseUrl);
    let accentHue = state(
      readCachedAccentHue() ?? Math.floor(Math.random() * 360),
    );
    let randomAccent = state(readCachedAccentHue() === null);
    let signupEnabled = state(true);
    let requireStrongPasswords = state(true);
    let requireEmail = state(false);
    let backgroundImage = state<string | null>(null);
    let error = state("");
    let submitting = state(false);
    let needsSetup = state(false);
    reactiveEffect(() => {
      if (auth.user) goto("/");
    });
    reactiveEffect(() => {
      if (auth.user) return;
      applyAccentHue(accentHue.value);
    });
    // Phone: back out of logging in to the app, offline (offline first).
    function backToApp() {
      onboarding.completeOffline();
      goto("/");
    }
    onMount(() => {
      if (!isNativePlatform()) return;
      mobileBack.set(backToApp);
      return () => mobileBack.clear();
    });
    onMount(() => {
      // No per-account theme setting exists before login, so the APK's
      // login screen always follows the system theme (no manual toggle).
      if (isNativePlatform()) themeStore.previewSystem();
      return () => {
        if (isNativePlatform()) themeStore.restore();
      };
    });
    onMount(async () => {
      // Mobile only: no server is picked yet (onboarding.mode === null), so
      // there's no real backend to ask, this login page is about to be
      // redirected away from by the root layout's own guard anyway. Without
      // this, the request resolves same-origin against the WebView's own
      // bundled app shell instead of a real server, hits its own SPA
      // fallback, and gets index.html back where JSON was expected,
      // `.json()` then throws a raw "Unexpected token '<'" parse error.
      if (onboarding.needsSetup) return;
      const [settingsRes, setupRes] = await Promise.all([
        api.fetch("/api/settings"),
        api.fetch("/api/setup-status"),
      ]);
      if (setupRes.ok) {
        const setup = await setupRes.json();
        needsSetup.value = setup.needsSetup;
      }
      if (!settingsRes.ok) return;
      const settings: Settings = await settingsRes.json();
      signupEnabled.value = settings.signupEnabled;
      requireStrongPasswords.value = settings.requireStrongPasswords;
      requireEmail.value = settings.requireEmail;
      if (settings.defaultAccentHue !== null) {
        accentHue.value = settings.defaultAccentHue;
        cacheAccentHue(settings.defaultAccentHue);
        randomAccent.value = false;
      } else {
        cacheAccentHue(null);
        accentHue.value = Math.floor(Math.random() * 360);
        randomAccent.value = true;
      }
      if (!signupEnabled.value) mode.value = "login";
      backgroundImage.value = settings.backgroundImage;
    });
    async function submit(event: SubmitEvent) {
      event.preventDefault();
      error.value = "";
      if (needsSetup.value || mode.value === "register") {
        // Client-side checks for instant feedback; register() still
        // re-validates server-side regardless (defense in depth).
        if (requireEmail.value && !email.value) {
          error.value = "Email is required";
          return;
        }
        if (password.value !== confirmPassword.value) {
          error.value = "Passwords don't match";
          return;
        }
        const check = validatePassword(
          password.value,
          requireStrongPasswords.value,
        );
        if (!check.valid) {
          error.value = check.reason ?? "Invalid password";
          return;
        }
      }
      submitting.value = true;
      try {
        if (needsSetup.value || mode.value === "register") {
          await auth.register(
            username.value,
            password.value,
            email.value,
            accentHue.value,
          );
          // New account: ask once about the opt-in voice analysis.
          goto("/welcome");
        } else {
          await auth.login(identifier.value, password.value);
          goto("/");
        }
      } catch (err) {
        error.value = (err as Error).message;
      } finally {
        submitting.value = false;
      }
    }
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>
              {needsSetup.value
                ? "Set up recoral"
                : mode.value === "login"
                  ? "Log in to recoral"
                  : "Sign up for recoral"}
            </title>{" "}
          </>{" "}
          <section
            className={[
              "relative flex min-h-dvh items-center justify-center bg-white px-4 dark:bg-black",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            {backgroundImage.value ? (
              <>
                {" "}
                <div
                  className={["absolute inset-0 overflow-hidden"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <img
                    src={backgroundImage.value}
                    alt={""}
                    className={["size-full object-cover"]
                      .filter(Boolean)
                      .join(" ")}
                  />{" "}
                  <div
                    className={["absolute inset-0 bg-black/60 backdrop-blur-sm"]
                      .filter(Boolean)
                      .join(" ")}
                  ></div>{" "}
                </div>{" "}
              </>
            ) : null}{" "}
            {!isNativePlatform() ? (
              <>
                {" "}
                <div
                  className={["absolute top-4 right-4 z-10"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <ThemeToggle />{" "}
                </div>{" "}
              </>
            ) : null}{" "}
            <div
              className={["card relative z-10 w-full max-w-sm p-8"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              {isNativePlatform() ? (
                <button
                  type={"button"}
                  aria-label={"Back"}
                  onClick={eventHandler(backToApp)}
                  className="absolute top-4 left-4 flex size-9 items-center justify-center rounded-full text-gray-600 transition hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 18l-6-6 6-6" />
                  </svg>
                </button>
              ) : null}
              <div
                className={["mb-4 flex flex-col items-start gap-2"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <LogoWordmark
                  size={"size-14"}
                  textSize={"text-3xl"}
                  colored={
                    randomAccent.value &&
                    !needsSetup.value &&
                    mode.value !== "register"
                  }
                />{" "}
                {isNativePlatform() ? (
                  <>
                    {" "}
                    <p
                      className={[
                        "self-center text-center text-sm text-gray-400",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" Server: "}
                      <span
                        className={["text-gray-600 dark:text-gray-300"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {serverUrl.value}
                      </span>{" "}
                    </p>{" "}
                  </>
                ) : null}{" "}
                <h1
                  className={[
                    "text-base font-semibold text-gray-700 dark:text-gray-300",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  {needsSetup.value
                    ? "Welcome"
                    : mode.value === "login"
                      ? "Login:"
                      : "Create account"}{" "}
                </h1>{" "}
                {needsSetup.value ? (
                  <>
                    {" "}
                    <p
                      className={["text-sm text-gray-500 dark:text-gray-400"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {
                        " This server doesn't have an account yet. Set up the first one, it'll be the admin. "
                      }
                    </p>{" "}
                  </>
                ) : null}{" "}
              </div>{" "}
              <form
                className={["flex flex-col gap-4"].filter(Boolean).join(" ")}
                onSubmit={eventHandler(submit)}
              >
                {" "}
                {error.value ? (
                  <>
                    {" "}
                    <p
                      className={[
                        "rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600 dark:bg-red-950/40 dark:text-red-400",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      {error.value}{" "}
                    </p>{" "}
                  </>
                ) : null}{" "}
                {!needsSetup.value && mode.value === "login" ? (
                  <>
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
                        {"Username or email"}
                      </span>{" "}
                      <Input
                        value={identifier.value}
                        required={true}
                        autoComplete={"username"}
                        className={["form-input"].filter(Boolean).join(" ")}
                        onChange={eventHandler((event: any) => {
                          identifier.value = event.currentTarget.value;
                        })}
                      />{" "}
                    </label>{" "}
                  </>
                ) : (
                  <>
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
                        value={username.value}
                        required={true}
                        minLength={3}
                        maxLength={32}
                        pattern={USERNAME_HTML_PATTERN}
                        autoComplete={"username"}
                        className={["form-input"].filter(Boolean).join(" ")}
                        onChange={eventHandler((event: any) => {
                          username.value = event.currentTarget.value;
                        })}
                      />{" "}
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
                        value={email.value}
                        required={requireEmail.value}
                        autoComplete={"email"}
                        className={["form-input"].filter(Boolean).join(" ")}
                        onChange={eventHandler((event: any) => {
                          email.value = event.currentTarget.value;
                        })}
                      />{" "}
                    </label>{" "}
                  </>
                )}{" "}
                <label
                  className={["flex flex-col gap-1.5"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <span className={["form-label"].filter(Boolean).join(" ")}>
                    {"Password"}
                  </span>{" "}
                  <PasswordInput
                    value={password.value}
                    onValueChange={(__value) => {
                      password.value = __value;
                    }}
                    required={true}
                    minlength={
                      needsSetup.value || mode.value === "register"
                        ? 8
                        : undefined
                    }
                    autocomplete={
                      needsSetup.value || mode.value === "register"
                        ? "new-password"
                        : "current-password"
                    }
                  />{" "}
                  {needsSetup.value || mode.value === "register" ? (
                    <>
                      {" "}
                      <PasswordStrengthHint
                        password={password.value}
                        requireStrong={requireStrongPasswords.value}
                      />{" "}
                    </>
                  ) : null}{" "}
                </label>{" "}
                {needsSetup.value || mode.value === "register" ? (
                  <>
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
                        {"Confirm password"}
                      </span>{" "}
                      <PasswordInput
                        value={confirmPassword.value}
                        onValueChange={(__value) => {
                          confirmPassword.value = __value;
                        }}
                        required={true}
                        minlength={8}
                        autocomplete={"new-password"}
                      />{" "}
                      <PasswordMatchHint
                        password={password.value}
                        confirm={confirmPassword.value}
                      />{" "}
                    </label>{" "}
                  </>
                ) : null}{" "}
                {needsSetup.value || mode.value === "register" ? (
                  <>
                    {" "}
                    <div
                      className={["flex flex-col gap-1.5"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <span
                        className={["form-label"].filter(Boolean).join(" ")}
                      >
                        {"Accent color"}
                      </span>{" "}
                      <ColorPicker
                        value={accentHue.value}
                        onselect={(hue) => (accentHue.value = hue)}
                      />{" "}
                    </div>{" "}
                  </>
                ) : null}{" "}
                <button
                  type={"submit"}
                  disabled={submitting.value}
                  className={[
                    "mt-2 rounded-full bg-accent-500 py-2.5 text-sm font-semibold text-white transition hover:bg-accent-600 disabled:opacity-60",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  {needsSetup.value
                    ? "Create admin account"
                    : mode.value === "login"
                      ? "Log in"
                      : "Create account"}{" "}
                </button>{" "}
              </form>{" "}
              {!needsSetup.value && signupEnabled.value ? (
                <>
                  {" "}
                  <button
                    type={"button"}
                    className={[
                      "mt-6 w-full text-center text-sm text-accent-600 hover:underline dark:text-accent-400",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(
                      () =>
                        (mode.value =
                          mode.value === "login" ? "register" : "login"),
                    )}
                  >
                    {" "}
                    {mode.value === "login"
                      ? "Don't have an account? Sign up"
                      : "Already have an account? Log in"}{" "}
                  </button>{" "}
                </>
              ) : null}{" "}
              {isNativePlatform() ? (
                <>
                  {" "}
                  <button
                    type={"button"}
                    className={[
                      "mt-3 w-full text-center text-sm text-gray-400 hover:underline",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(() => goto("/setup"))}
                  >
                    {" Not your server? Change it "}
                  </button>{" "}
                </>
              ) : null}{" "}
            </div>{" "}
          </section>
        </>
      ),
      exposed: {},
    };
  });
}
