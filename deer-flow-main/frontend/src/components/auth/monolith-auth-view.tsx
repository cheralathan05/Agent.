"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import { RememberSessionOption } from "@/components/auth/remember-session-option";
import { MonolithDestinationPortal } from "@/components/monolith-destination-portal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BRAND } from "@/config/brand";
import { isValidEmail } from "@/core/auth/email";
import {
  buildOAuthStartUrl,
  fetchAuthProviders,
  fetchGoogleClientConfig,
  loadGoogleIdentityScript,
  loginWithGoogleIdToken,
  splitSsoProviders,
  type GooglePublicConfig,
  type SsoProvider,
} from "@/core/auth/google-oauth";
import {
  loadRememberLoginPreference,
  saveRememberLoginPreference,
  saveRememberSessionPreference,
} from "@/core/auth/remember-login";
import {
  canCreateRegularAccount,
  fetchSetupStatus,
  type SetupStatusResponse,
} from "@/core/auth/setup";
import { parseAuthError } from "@/core/auth/types";
import { useI18n } from "@/core/i18n/hooks";

interface MonolithAuthPortalViewProps {
  redirectPath?: string;
  initialError?: string;
  skipAnimation?: boolean;
  onExitToSite?: () => void;
  onAuthSuccess: (authMode: "signin" | "signup", redirectPath: string) => void;
}

export function MonolithAuthPortalView({
  redirectPath = "/workspace",
  initialError = "",
  skipAnimation = false,
  onExitToSite,
  onAuthSuccess,
}: MonolithAuthPortalViewProps) {
  const { t } = useI18n();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [ssoProviders, setSsoProviders] = useState<SsoProvider[]>([]);
  const [providersPhase, setProvidersPhase] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [googleConfig, setGoogleConfig] = useState<GooglePublicConfig | null>(
    null,
  );
  const providersPromiseRef = useRef<Promise<{
    providers: SsoProvider[];
    reachable: boolean;
  }> | null>(null);
  const [setupStatus, setSetupStatus] = useState<SetupStatusResponse | null>(
    null,
  );
  const [setupStatusPhase, setSetupStatusPhase] = useState<
    "checking" | "ready" | "unavailable"
  >("checking");
  const [setupStatusAttempt, setSetupStatusAttempt] = useState(0);
  const [error, setError] = useState(initialError);
  const [showSsoHint, setShowSsoHint] = useState(false);
  const [googleNotice, setGoogleNotice] = useState("");
  const [googleConnecting, setGoogleConnecting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetMode, setResetMode] = useState<"none" | "request" | "confirm">(
    "none",
  );
  const [resetEmail, setResetEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [resetMessage, setResetMessage] = useState("");
  const [resetBusy, setResetBusy] = useState(false);

  const regularSignupAllowed = canCreateRegularAccount({
    checked: setupStatusPhase === "ready",
    status: setupStatus,
  });
  const systemNeedsAdminSetup = setupStatus?.needs_setup === true;
  const showSetupStatusUnavailable =
    setupStatusPhase === "unavailable" ||
    (setupStatusAttempt > 0 && setupStatusPhase === "checking");

  useEffect(() => {
    const preference = loadRememberLoginPreference();
    setRememberMe(preference.rememberMe);
    if (preference.email) {
      setEmail(preference.email);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setSetupStatusPhase("checking");

    void fetchSetupStatus()
      .then((data) => {
        if (cancelled) return;
        setSetupStatus(data);
        setSetupStatusPhase("ready");
      })
      .catch(() => {
        if (!cancelled) {
          setSetupStatus(null);
          setSetupStatusPhase("unavailable");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [setupStatusAttempt]);

  const resolveGoogleTokenResult = useCallback(
    async (idToken: string, rememberSession: boolean) => {
      const result = await loginWithGoogleIdToken({
        idToken,
        rememberMe: rememberSession,
      });
      if (result.ok) {
        onAuthSuccess(
          result.needsSetup ? "signup" : "signin",
          result.needsSetup ? "/setup" : redirectPath,
        );
        return;
      }
      setGoogleConnecting(false);
      if (result.errorCode === "account_disabled") {
        setError(t.login.errors.account_disabled);
      } else if (result.errorCode === "sso_account_exists") {
        setError(t.login.errors.sso_account_exists);
      } else if (result.errorCode === "sso_not_allowed") {
        setError(t.login.errors.sso_not_allowed);
      } else if (result.errorCode === "network_error") {
        setError(t.login.networkError);
      } else if (result.errorCode === "rate_limited") {
        setError(result.message);
      } else {
        setError(t.login.errors.sso_failed);
      }
    },
    [onAuthSuccess, redirectPath, t],
  );

  useEffect(() => {
    let cancelled = false;
    setProvidersPhase("loading");

    const promise = fetchAuthProviders();
    providersPromiseRef.current = promise;

    void promise.then((result) => {
      if (cancelled) return;
      if (result.reachable) {
        setSsoProviders(result.providers);
        setProvidersPhase("ready");
      } else {
        setProvidersPhase("error");
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const { googleProvider, otherProviders: otherSsoProviders } =
    splitSsoProviders(ssoProviders);

  // When a Google provider is advertised, inspect its public client metadata
  // so One Tap (if enabled server-side) can be initialized without extra calls
  // on deployments without Google SSO.
  useEffect(() => {
    if (!googleProvider) return;
    let cancelled = false;
    let cancelOneTap: (() => void) | null = null;

    void fetchGoogleClientConfig().then(async (cfg) => {
      if (cancelled || !cfg) return;
      setGoogleConfig(cfg);
      if (!cfg.enabled || !cfg.one_tap_enabled || !cfg.client_id) return;

      const googleId = await loadGoogleIdentityScript();
      if (cancelled || !googleId) return;

      googleId.initialize({
        client_id: cfg.client_id,
        auto_select: false,
        cancel_on_tap_outside: true,
        ...(cfg.hosted_domain ? { hd: cfg.hosted_domain } : {}),
        callback: (response) => {
          if (!response.credential || cancelled) return;
          setError("");
          setGoogleNotice("");
          setGoogleConnecting(true);
          saveRememberSessionPreference(rememberMe);
          void resolveGoogleTokenResult(response.credential, rememberMe);
        },
      });
      googleId.prompt();
      cancelOneTap = () => googleId.cancel();
    });

    return () => {
      cancelled = true;
      cancelOneTap?.();
    };
  }, [googleProvider, rememberMe, resolveGoogleTokenResult]);

  const handleGoogleContinue = async () => {
    if (loading || googleConnecting) return;
    setError("");
    setGoogleNotice("");
    setGoogleConnecting(true);
    saveRememberSessionPreference(rememberMe);

    let resolvedGoogle = googleProvider;
    let providersReachable = providersPhase === "ready";
    let resolvedConfig = googleConfig;

    if (providersPhase === "loading" && providersPromiseRef.current) {
      const pendingResult = await providersPromiseRef.current;
      providersReachable = pendingResult.reachable;
      if (pendingResult.reachable) {
        setSsoProviders(pendingResult.providers);
        setProvidersPhase("ready");
        resolvedGoogle = splitSsoProviders(pendingResult.providers).googleProvider;
      } else {
        setProvidersPhase("error");
      }
    } else if (!resolvedGoogle) {
      const freshResult = await fetchAuthProviders();
      providersReachable = freshResult.reachable;
      if (freshResult.reachable) {
        setSsoProviders(freshResult.providers);
        setProvidersPhase("ready");
        resolvedGoogle = splitSsoProviders(freshResult.providers).googleProvider;
      } else {
        setProvidersPhase("error");
      }
    }

    if (resolvedGoogle) {
      window.location.href = buildOAuthStartUrl({
        providerId: resolvedGoogle.id,
        nextPath: redirectPath,
        rememberMe,
      });
      return;
    }

    if (!resolvedConfig && providersReachable) {
      resolvedConfig = await fetchGoogleClientConfig();
      if (resolvedConfig) {
        setGoogleConfig(resolvedConfig);
      }
    }

    if (resolvedConfig?.enabled && resolvedConfig.redirect_flow_enabled) {
      window.location.href = buildOAuthStartUrl({
        providerId: resolvedConfig.provider_id,
        nextPath: redirectPath,
        rememberMe,
      });
      return;
    }

    if (resolvedConfig?.enabled && resolvedConfig.client_id) {
      const googleId = await loadGoogleIdentityScript();
      if (googleId) {
        let handled = false;
        googleId.initialize({
          client_id: resolvedConfig.client_id,
          auto_select: false,
          ux_mode: "popup",
          ...(resolvedConfig.hosted_domain
            ? { hd: resolvedConfig.hosted_domain }
            : {}),
          callback: (response) => {
            if (handled) return;
            handled = true;
            if (!response.credential) {
              setGoogleConnecting(false);
              setGoogleNotice(t.login.googlePopupBlocked);
              return;
            }
            void resolveGoogleTokenResult(response.credential, rememberMe);
          },
        });
        googleId.prompt((notification) => {
          if (handled) return;
          if (
            notification.isNotDisplayed?.() ||
            notification.isSkippedMoment?.() ||
            notification.isDismissedMoment?.()
          ) {
            handled = true;
            setGoogleConnecting(false);
            setGoogleNotice(t.login.googlePopupBlocked);
          }
        });
        return;
      }
    }

    setGoogleConnecting(false);
    setGoogleNotice(
      providersReachable
        ? t.login.googleNotConfigured
        : t.login.googleUnavailable,
    );
  };

  const handleSubmit = async (e: React.FormEvent, isLogin: boolean) => {
    e.preventDefault();
    setError("");
    setShowSsoHint(false);

    const canSubmitInitialAdmin = !isLogin && systemNeedsAdminSetup;
    if (!isLogin && !regularSignupAllowed && !canSubmitInitialAdmin) {
      setError(t.login.adminSetupRequiredDescription);
      return;
    }

    const address = email.trim();
    if (!isValidEmail(address)) {
      setError(t.login.errors.invalid_email);
      return;
    }

    if (password.length < (isLogin ? 6 : 8)) {
      setError(
        isLogin
          ? t.login.errors.password_too_short
          : t.login.errors.registration_password_too_short,
      );
      return;
    }

    setLoading(true);
    try {
      const endpoint = isLogin
        ? "/api/v1/auth/login/local"
        : canSubmitInitialAdmin
          ? "/api/v1/auth/initialize"
          : "/api/v1/auth/register";
      const body = isLogin
        ? new URLSearchParams({
            password,
            remember_me: String(rememberMe),
            username: address,
          })
        : JSON.stringify({ email: address, password, remember_me: rememberMe });

      const headers: HeadersInit = isLogin
        ? { "Content-Type": "application/x-www-form-urlencoded" }
        : { "Content-Type": "application/json" };

      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body,
        credentials: "include",
      });

      if (!res.ok) {
        const data = await res.json();
        const authError = parseAuthError(data);
        setError(
          isLogin && authError.code === "account_disabled"
            ? t.login.errors.account_disabled
            : authError.message,
        );
        if (isLogin && ssoProviders.length > 0) {
          setShowSsoHint(true);
        }
        return;
      }

      saveRememberLoginPreference({ email: address, rememberMe });
      onAuthSuccess(isLogin ? "signin" : "signup", redirectPath);
    } catch {
      setError(t.login.networkError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <MonolithDestinationPortal
      initialStage={skipAnimation || initialError ? "login" : "visor"}
      skipAnimation={skipAnimation}
      onExitToSite={onExitToSite}
      renderForm={(formMode, switchMode) => {
        const isLogin = formMode === "login";
        return (
          <div className="space-y-5 text-white">
            <div className="text-center">
              <p className="font-mono text-[10px] tracking-[0.28em] text-zinc-400 uppercase">
                {BRAND.tagline}
              </p>
              <h1 className="font-display mt-2 text-2xl font-bold tracking-[0.16em] text-white sm:text-3xl">
                {BRAND.name}
              </h1>
              <p className="mt-1.5 text-sm text-zinc-400">
                {isLogin ? t.login.signInTitle : t.login.createAccountTitle}
              </p>
            </div>

            {showSetupStatusUnavailable && (
              <div
                role="status"
                aria-live="polite"
                className="border-l-2 border-amber-500 ps-3 text-sm"
              >
                <p className="font-medium text-white">
                  {t.login.serviceUnavailableTitle}
                </p>
                <p className="mt-1 text-zinc-400">
                  {t.login.serviceUnavailableDescription}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3 border-white/20 bg-white/5 text-white hover:bg-white/10"
                  disabled={setupStatusPhase === "checking"}
                  onClick={() => {
                    setSetupStatusPhase("checking");
                    setSetupStatusAttempt((attempt) => attempt + 1);
                  }}
                >
                  {setupStatusPhase === "checking"
                    ? t.login.pleaseWait
                    : t.login.retry}
                </Button>
              </div>
            )}

            {systemNeedsAdminSetup && isLogin && (
              <div className="border-l-2 border-blue-400 ps-3 text-sm">
                <p className="font-medium text-white">
                  {t.login.adminSetupRequiredTitle}
                </p>
                <p className="mt-1 text-zinc-400">
                  {t.login.adminSetupRequiredDescription}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setShowSsoHint(false);
                    setGoogleNotice("");
                    switchMode("signup");
                  }}
                  className="mt-2 inline-block cursor-pointer font-medium text-blue-400 hover:underline"
                >
                  {t.login.createAdminAccount}
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                void handleSubmit(e, isLogin);
              }}
              noValidate
              className="space-y-3"
            >
              <div className="flex flex-col space-y-1.5">
                <label
                  htmlFor="portal-email"
                  className="text-xs font-medium tracking-wide text-zinc-300"
                >
                  {t.login.email}
                </label>
                <Input
                  id="portal-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t.login.emailPlaceholder}
                  required
                  className="border-white/15 bg-white/5 text-white placeholder:text-zinc-500 focus-visible:border-white/40"
                />
              </div>

              <div className="flex flex-col space-y-1.5">
                <label
                  htmlFor="portal-password"
                  className="text-xs font-medium tracking-wide text-zinc-300"
                >
                  {t.login.password}
                </label>
                <Input
                  id="portal-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.login.passwordPlaceholder}
                  required
                  minLength={isLogin ? 6 : 8}
                  className="border-white/15 bg-white/5 text-white placeholder:text-zinc-500 focus-visible:border-white/40"
                />
              </div>

              <div className="flex items-center justify-between gap-2 [&_span]:text-zinc-300">
                <RememberSessionOption
                  checked={rememberMe}
                  onCheckedChange={setRememberMe}
                />
                {isLogin && (
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(email);
                      setResetMessage("");
                      setError("");
                      setResetMode((prev) =>
                        prev === "none" ? "request" : "none",
                      );
                    }}
                    className="cursor-pointer text-xs text-zinc-400 underline-offset-4 hover:text-white hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>

              {error && <p className="text-sm text-red-400">{error}</p>}

              <Button
                type="submit"
                className="h-10 w-full bg-white font-mono text-xs font-semibold tracking-[0.16em] text-black uppercase hover:bg-zinc-200"
                disabled={loading}
              >
                {loading
                  ? t.login.pleaseWait
                  : isLogin
                    ? t.login.signIn
                    : t.login.createAccount}
              </Button>
            </form>

            {resetMode !== "none" && (
              <div className="space-y-3 rounded-lg border border-white/15 bg-white/[0.04] p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-white">
                    {resetMode === "request"
                      ? "Reset Password"
                      : "Enter Reset Token"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setResetMode("none")}
                    className="text-zinc-400 hover:text-white"
                  >
                    Close
                  </button>
                </div>

                {resetMode === "request" ? (
                  <div className="space-y-2.5">
                    <Input
                      type="email"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="Account email address"
                      className="border-white/15 bg-black/50 text-xs text-white"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={resetBusy || !resetEmail.trim()}
                        onClick={async () => {
                          setResetBusy(true);
                          setResetMessage("");
                          try {
                            const res = await fetch(
                              "/api/v1/auth/forgot-password",
                              {
                                method: "POST",
                                headers: {
                                  "Content-Type": "application/json",
                                },
                                body: JSON.stringify({
                                  email: resetEmail.trim(),
                                }),
                              },
                            );
                            const data = (await res.json()) as {
                              message?: string;
                            };
                            setResetMessage(
                              data.message ??
                                "Reset instructions issued. Check email or server log.",
                            );
                            if (res.ok) setResetMode("confirm");
                          } catch {
                            setResetMessage(
                              "Unable to submit password reset request.",
                            );
                          } finally {
                            setResetBusy(false);
                          }
                        }}
                        className="h-8 bg-white text-xs text-black hover:bg-zinc-200"
                      >
                        {resetBusy ? "Sending..." : "Send Reset Token"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setResetMode("confirm")}
                        className="h-8 text-xs text-zinc-300"
                      >
                        Have a token?
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <Input
                      type="text"
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Paste reset token"
                      className="border-white/15 bg-black/50 text-xs text-white"
                    />
                    <Input
                      type="password"
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="New password (min 8 chars)"
                      className="border-white/15 bg-black/50 text-xs text-white"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={
                        resetBusy ||
                        resetToken.trim().length < 16 ||
                        resetNewPassword.length < 8
                      }
                      onClick={async () => {
                        setResetBusy(true);
                        setResetMessage("");
                        try {
                          const res = await fetch(
                            "/api/v1/auth/reset-password",
                            {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                token: resetToken.trim(),
                                new_password: resetNewPassword,
                              }),
                            },
                          );
                          const data = (await res.json()) as {
                            message?: string;
                            detail?: { message?: string } | string;
                          };
                          if (!res.ok) {
                            const msg =
                              typeof data.detail === "string"
                                ? data.detail
                                : (data.detail?.message ??
                                  "Reset failed; verify token.");
                            setResetMessage(msg);
                          } else {
                            setResetMessage(
                              data.message ?? "Password updated.",
                            );
                            setResetToken("");
                            setResetNewPassword("");
                            setResetMode("none");
                          }
                        } catch {
                          setResetMessage("Reset request failed.");
                        } finally {
                          setResetBusy(false);
                        }
                      }}
                      className="h-8 bg-white text-xs text-black hover:bg-zinc-200"
                    >
                      {resetBusy ? "Resetting..." : "Update Password"}
                    </Button>
                  </div>
                )}

                {resetMessage && (
                  <p className="text-[11px] text-zinc-300">{resetMessage}</p>
                )}
              </div>
            )}

            {/* Or Continue With Divider */}
            <div className="relative my-3">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-white/15" />
              </div>
              <div className="relative flex justify-center font-mono text-[10px] tracking-[0.2em] uppercase">
                <span className="bg-black/75 px-2.5 text-zinc-400">
                  {t.login.orContinueWith}
                </span>
              </div>
            </div>

            {showSsoHint && (
              <p className="text-center text-sm text-zinc-400">
                {t.login.ssoHint}
              </p>
            )}

            {/* Animated Continue with Google CTA */}
            <div className="space-y-2">
              <GoogleAuthButton
                label={t.login.continueWithGoogle}
                connectingLabel={t.login.connectingGoogle}
                isConnecting={googleConnecting}
                disabled={loading}
                onClick={() => {
                  void handleGoogleContinue();
                }}
              />

              {googleNotice && (
                <p
                  role="status"
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-center text-[11px] leading-relaxed text-zinc-300"
                >
                  {googleNotice}
                </p>
              )}

              {otherSsoProviders.map((provider) => (
                <Button
                  key={provider.id}
                  type="button"
                  variant="outline"
                  className="w-full border-white/20 bg-white/5 text-white hover:bg-white/10"
                  disabled={loading || googleConnecting}
                  onClick={() => {
                    saveRememberSessionPreference(rememberMe);
                    window.location.href = buildOAuthStartUrl({
                      providerId: provider.id,
                      nextPath: redirectPath,
                      rememberMe,
                    });
                  }}
                >
                  {t.login.continueWith(provider.display_name)}
                </Button>
              ))}
            </div>

            {(regularSignupAllowed || systemNeedsAdminSetup || !isLogin) && (
              <div className="text-center text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setShowSsoHint(false);
                    setGoogleNotice("");
                    switchMode(isLogin ? "signup" : "login");
                  }}
                  className="cursor-pointer text-zinc-300 underline-offset-4 transition-colors hover:text-white hover:underline"
                >
                  {isLogin
                    ? t.login.noAccountSignUp
                    : t.login.haveAccountSignIn}
                </button>
              </div>
            )}

            <div className="text-center text-xs text-zinc-500">
              {onExitToSite ? (
                <button
                  type="button"
                  onClick={onExitToSite}
                  className="cursor-pointer hover:text-zinc-300 hover:underline"
                >
                  {t.login.backToHome}
                </button>
              ) : (
                <Link href="/" className="hover:text-zinc-300 hover:underline">
                  {t.login.backToHome}
                </Link>
              )}
            </div>
          </div>
        );
      }}
    />
  );
}
