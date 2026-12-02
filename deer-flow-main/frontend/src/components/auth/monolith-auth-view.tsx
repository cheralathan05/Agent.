"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { RememberSessionOption } from "@/components/auth/remember-session-option";
import { MonolithDestinationPortal } from "@/components/monolith-destination-portal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BRAND } from "@/config/brand";
import { isValidEmail } from "@/core/auth/email";
import {
  loadRememberLoginPreference,
  saveRememberLoginPreference,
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
  const [ssoProviders, setSsoProviders] = useState<
    { id: string; display_name: string; type: string }[]
  >([]);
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

  useEffect(() => {
    let cancelled = false;

    void fetch("/api/v1/auth/providers")
      .then((r) => r.json())
      .then(
        (data: {
          providers: { id: string; display_name: string; type: string }[];
        }) => {
          if (!cancelled) {
            setSsoProviders(data.providers ?? []);
          }
        },
      )
      .catch(() => {
        // Ignore errors; no SSO providers shown
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const googleProvider = ssoProviders.find(
    (p) =>
      p.id.toLowerCase().includes("google") ||
      p.display_name.toLowerCase().includes("google"),
  );
  const otherSsoProviders = ssoProviders.filter((p) => p !== googleProvider);

  const handleGoogleContinue = () => {
    if (loading || googleConnecting) return;
    setError("");
    setGoogleNotice("");
    setGoogleConnecting(true);

    window.setTimeout(() => {
      if (googleProvider) {
        window.location.href = `/api/v1/auth/oauth/${googleProvider.id}?next=${encodeURIComponent(redirectPath)}&remember_me=${String(rememberMe)}`;
        return;
      }
      setGoogleConnecting(false);
      setGoogleNotice(
        "Google OAuth client is not configured on this local server yet — configure Google SSO in your backend settings or use email above.",
      );
    }, 450);
  };

  const handleSubmit = async (e: React.FormEvent, isLogin: boolean) => {
    e.preventDefault();
    setError("");
    setShowSsoHint(false);

    if (!isLogin && !regularSignupAllowed) {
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
      initialStage={
        skipAnimation || initialError || systemNeedsAdminSetup
          ? "login"
          : "select"
      }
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

            {systemNeedsAdminSetup && (
              <div className="border-l-2 border-blue-400 ps-3 text-sm">
                <p className="font-medium text-white">
                  {t.login.adminSetupRequiredTitle}
                </p>
                <p className="mt-1 text-zinc-400">
                  {t.login.adminSetupRequiredDescription}
                </p>
                <Link
                  href="/setup"
                  className="mt-2 inline-block font-medium text-blue-400 hover:underline"
                >
                  {t.login.createAdminAccount}
                </Link>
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
              <button
                type="button"
                data-testid="google-auth-btn"
                disabled={loading || googleConnecting}
                onClick={handleGoogleContinue}
                className="group relative w-full cursor-pointer overflow-hidden rounded-xl p-[1.5px] transition-transform duration-200 hover:scale-[1.015] active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {/* 4-Color Google Chromatic Border Glow Layer */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-1 opacity-45 blur-md transition-opacity duration-500 group-hover:opacity-90"
                  style={{
                    background:
                      "conic-gradient(from 90deg at 50% 50%, #4285F4 0deg, #34A853 90deg, #FBBC05 180deg, #EA4335 270deg, #4285F4 360deg)",
                  }}
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-xl opacity-55 transition-opacity duration-300 group-hover:opacity-100"
                  style={{
                    background:
                      "linear-gradient(110deg, #4285F4 0%, #EA4335 35%, #FBBC05 68%, #34A853 100%)",
                  }}
                />

                {/* Inner Tactile Obsidian Glass Pill */}
                <span className="relative flex h-11 w-full items-center justify-between overflow-hidden rounded-[10.5px] bg-[#0B0C10]/95 px-4 text-xs font-medium tracking-wide text-white backdrop-blur-xl transition-colors duration-300 group-hover:bg-[#10121A]">
                  {/* Diagonal Specular Shimmer */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/12 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-full"
                  />

                  {/* Left: Multi-Color Google "G" Orb with Ambient Ring */}
                  <span className="relative flex items-center gap-3">
                    <span className="relative flex size-6 items-center justify-center rounded-full bg-white shadow-[0_2px_10px_rgba(255,255,255,0.22)] transition-transform duration-300 group-hover:scale-110">
                      <svg
                        viewBox="0 0 24 24"
                        className="size-3.5"
                        aria-hidden="true"
                      >
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                        />
                      </svg>
                    </span>

                    {/* Kinetic Text Roll */}
                    <span className="relative inline-flex h-4 flex-col overflow-hidden font-sans text-xs font-semibold tracking-[0.03em] text-zinc-100">
                      <span className="flex h-4 shrink-0 items-center transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-full">
                        {googleConnecting
                          ? "Connecting to Google..."
                          : "Continue with Google"}
                      </span>
                      <span
                        aria-hidden="true"
                        className="flex h-4 shrink-0 items-center text-white transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-full"
                      >
                        {googleConnecting
                          ? "Connecting to Google..."
                          : "Continue with Google"}
                      </span>
                    </span>
                  </span>

                  {/* Right: 4-Color Connecting Dots or Sliding Arrow */}
                  {googleConnecting ? (
                    <span
                      className="flex items-center gap-1"
                      aria-hidden="true"
                    >
                      <span className="size-1.5 animate-bounce rounded-full bg-[#4285F4] [animation-delay:-0.3s]" />
                      <span className="size-1.5 animate-bounce rounded-full bg-[#EA4335] [animation-delay:-0.15s]" />
                      <span className="size-1.5 animate-bounce rounded-full bg-[#FBBC05]" />
                      <span className="size-1.5 animate-bounce rounded-full bg-[#34A853] [animation-delay:0.15s]" />
                    </span>
                  ) : (
                    <span className="relative flex size-6 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-white/5 text-zinc-300 transition-colors duration-300 group-hover:border-white/30 group-hover:bg-white/15 group-hover:text-white">
                      <ArrowRight className="size-3.5 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-5" />
                      <ArrowRight
                        aria-hidden="true"
                        className="absolute size-3.5 -translate-x-5 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-0"
                      />
                    </span>
                  )}
                </span>
              </button>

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
                  disabled={loading}
                  onClick={() => {
                    window.location.href = `/api/v1/auth/oauth/${provider.id}?next=${encodeURIComponent(redirectPath)}&remember_me=${String(rememberMe)}`;
                  }}
                >
                  {t.login.continueWith(provider.display_name)}
                </Button>
              ))}
            </div>

            {(regularSignupAllowed || !isLogin) && (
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
