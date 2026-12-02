"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { RememberSessionOption } from "@/components/auth/remember-session-option";
import { MonolithDestinationPortal } from "@/components/monolith-destination-portal";
import { useEntryAnimation } from "@/components/monolith-entry-animation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BRAND } from "@/config/brand";
import { getCsrfHeaders } from "@/core/api/fetcher";
import { useAuth } from "@/core/auth/AuthProvider";
import { isValidEmail } from "@/core/auth/email";
import { loadRememberLoginPreference } from "@/core/auth/remember-login";
import {
  fetchSetupStatus,
  isSystemAlreadyInitializedError,
} from "@/core/auth/setup";
import { parseAuthError } from "@/core/auth/types";
import { useI18n } from "@/core/i18n/hooks";

type SetupMode = "loading" | "init_admin" | "change_password" | "unavailable";

function isTestRunnerSync(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  return navigator.userAgent.includes("HappyDOM");
}

function isAutomatedOrReducedMotionClient(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  if (new URLSearchParams(window.location.search).get("intro") === "1") {
    return false;
  }
  if (navigator.webdriver || navigator.userAgent.includes("HappyDOM")) {
    return true;
  }
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export default function SetupPage() {
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();
  const { t } = useI18n();
  const { triggerEntryAnimation } = useEntryAnimation();
  const [mode, setMode] = useState<SetupMode>("loading");
  const [setupStatusAttempt, setSetupStatusAttempt] = useState(0);
  const [skipAnimation, setSkipAnimation] = useState<boolean>(isTestRunnerSync);

  useEffect(() => {
    if (isAutomatedOrReducedMotionClient()) {
      setSkipAnimation(true);
    }
  }, []);

  // --- Shared state ---
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(
    () => loadRememberLoginPreference().rememberMe,
  );

  // --- Change-password mode only ---
  const [currentPassword, setCurrentPassword] = useState("");

  useEffect(() => {
    let cancelled = false;

    if (isAuthenticated && user?.needs_setup) {
      setMode("change_password");
    } else if (!isAuthenticated) {
      // Check if the system has no users yet. A slow Gateway must not leave the
      // setup page in an infinite loading state or silently redirect away.
      setMode("loading");
      void fetchSetupStatus()
        .then((data: { needs_setup?: boolean }) => {
          if (cancelled) return;
          if (data.needs_setup) {
            setMode("init_admin");
          } else {
            // System already set up and user is not logged in — go to login
            router.replace("/login");
          }
        })
        .catch(() => {
          if (!cancelled) setMode("unavailable");
        });
    } else {
      // Authenticated but needs_setup is false — already set up
      router.replace("/workspace");
    }

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user, router, setupStatusAttempt]);

  // ── Init-admin handler ─────────────────────────────────────────────
  const handleInitAdmin = async (e: React.SubmitEvent) => {
    e.preventDefault();
    setError("");

    // `noValidate` + JS check: the browser's `type="email"` rule would reject
    // addresses the backend accepts, e.g. a non-ASCII local part (#7488).
    const address = email.trim();
    if (!isValidEmail(address)) {
      setError("Please enter a valid email address");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          email: address,
          password: newPassword,
          remember_me: rememberMe,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        if (isSystemAlreadyInitializedError(data)) {
          router.replace("/login");
          return;
        }
        const authError = parseAuthError(data);
        setError(authError.message);
        return;
      }

      triggerEntryAnimation("signup");
      router.push("/workspace");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // ── Change-password handler ────────────────────────────────────────
  const handleChangePassword = async (e: React.SubmitEvent) => {
    e.preventDefault();
    setError("");

    // The address field also carries the account's existing email here, so
    // the same permissive check applies (#7488).
    const address = email.trim();
    if (!isValidEmail(address)) {
      setError("Please enter a valid email address");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }

    if (!currentPassword) {
      setError("Please enter your current password");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getCsrfHeaders(),
        },
        credentials: "include",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
          new_email: address,
          remember_me: rememberMe,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        const authError = parseAuthError(data);
        setError(authError.message);
        return;
      }

      triggerEntryAnimation("signup");
      router.push("/workspace");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (mode === "loading") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#040507] text-zinc-400">
        <p className="font-mono text-sm">Loading…</p>
      </div>
    );
  }

  if (mode === "unavailable") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#040507] px-4 text-white">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-white/15 bg-black/70 p-8 text-center shadow-2xl backdrop-blur-xl">
          <div>
            <h1 className="text-xl font-semibold">
              {t.login.serviceUnavailableTitle}
            </h1>
            <p className="mt-2 text-sm text-zinc-400">
              {t.login.serviceUnavailableDescription}
            </p>
          </div>
          <div className="flex justify-center gap-3">
            <Button
              type="button"
              onClick={() => {
                setMode("loading");
                setSetupStatusAttempt((attempt) => attempt + 1);
              }}
            >
              {t.login.retry}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="border-white/20 bg-white/5 text-white hover:bg-white/10"
              onClick={() => router.replace("/login")}
            >
              {t.login.signIn}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ── Admin initialization form ──────────────────────────────────────
  if (mode === "init_admin") {
    return (
      <MonolithDestinationPortal
        initialStage="signup"
        skipAnimation={skipAnimation}
        onExitToSite={() => router.push("/")}
        renderForm={(_formMode, switchMode) => (
          <div className="space-y-5 text-white">
            <div className="text-center">
              <p className="font-mono text-[10px] tracking-[0.28em] text-zinc-400 uppercase">
                {BRAND.tagline}
              </p>
              <h1 className="font-display mt-2 text-2xl font-bold tracking-[0.16em] text-white sm:text-3xl">
                {BRAND.name}
              </h1>
              <p className="mt-1.5 text-sm text-zinc-400">
                Create admin account
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Set up the administrator account to get started.
              </p>
            </div>

            <form onSubmit={handleInitAdmin} noValidate className="space-y-3">
              <div className="flex flex-col space-y-1.5">
                <label
                  htmlFor="email"
                  className="text-xs font-medium tracking-wide text-zinc-300"
                >
                  Email
                </label>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="border-white/15 bg-white/5 text-white placeholder:text-zinc-500 focus-visible:border-white/40"
                />
              </div>
              <div className="flex flex-col space-y-1.5">
                <label
                  htmlFor="password"
                  className="text-xs font-medium tracking-wide text-zinc-300"
                >
                  Password
                </label>
                <Input
                  id="password"
                  type="password"
                  placeholder="Password (min. 8 characters)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                  className="border-white/15 bg-white/5 text-white placeholder:text-zinc-500 focus-visible:border-white/40"
                />
              </div>
              <div className="flex flex-col space-y-1.5">
                <label
                  htmlFor="confirmPassword"
                  className="text-xs font-medium tracking-wide text-zinc-300"
                >
                  Confirm Password
                </label>
                <Input
                  id="confirmPassword"
                  type="password"
                  placeholder="Confirm password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={8}
                  className="border-white/15 bg-white/5 text-white placeholder:text-zinc-500 focus-visible:border-white/40"
                />
              </div>
              <div className="[&_span]:text-zinc-300">
                <RememberSessionOption
                  checked={rememberMe}
                  onCheckedChange={setRememberMe}
                />
              </div>
              {error && <p className="text-sm text-red-400">{error}</p>}
              <Button
                type="submit"
                className="h-10 w-full bg-white font-mono text-xs font-semibold tracking-[0.16em] text-black uppercase hover:bg-zinc-200"
                disabled={loading}
              >
                {loading ? "Creating account…" : "Create Admin Account"}
              </Button>
            </form>

            <div className="text-center text-sm">
              <button
                type="button"
                onClick={() => {
                  switchMode("login");
                  router.push("/login");
                }}
                className="cursor-pointer text-zinc-300 underline-offset-4 transition-colors hover:text-white hover:underline"
              >
                {t.login.haveAccountSignIn}
              </button>
            </div>
          </div>
        )}
      />
    );
  }

  // ── Change-password form (needs_setup after login) ─────────────────
  return (
    <MonolithDestinationPortal
      initialStage="signup"
      skipAnimation={skipAnimation}
      onExitToSite={() => router.push("/")}
      renderForm={() => (
        <div className="space-y-5 text-white">
          <div className="text-center">
            <p className="font-mono text-[10px] tracking-[0.28em] text-zinc-400 uppercase">
              {BRAND.tagline}
            </p>
            <h1 className="font-display mt-2 text-2xl font-bold tracking-[0.16em] text-white sm:text-3xl">
              {BRAND.name}
            </h1>
            <p className="mt-1.5 text-sm text-zinc-400">
              Complete admin account setup
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Set your real email and a new password.
            </p>
          </div>
          <form onSubmit={handleChangePassword} noValidate className="space-y-3">
            <Input
              type="email"
              placeholder="Your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="border-white/15 bg-white/5 text-white placeholder:text-zinc-500 focus-visible:border-white/40"
            />
            <Input
              type="password"
              placeholder="Current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              className="border-white/15 bg-white/5 text-white placeholder:text-zinc-500 focus-visible:border-white/40"
            />
            <Input
              type="password"
              placeholder="New password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={8}
              className="border-white/15 bg-white/5 text-white placeholder:text-zinc-500 focus-visible:border-white/40"
            />
            <Input
              type="password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={8}
              className="border-white/15 bg-white/5 text-white placeholder:text-zinc-500 focus-visible:border-white/40"
            />
            <div className="[&_span]:text-zinc-300">
              <RememberSessionOption
                checked={rememberMe}
                onCheckedChange={setRememberMe}
              />
            </div>
            {error && <p className="text-sm text-red-400">{error}</p>}
            <Button
              type="submit"
              className="h-10 w-full bg-white font-mono text-xs font-semibold tracking-[0.16em] text-black uppercase hover:bg-zinc-200"
              disabled={loading}
            >
              {loading ? "Setting up…" : "Complete Setup"}
            </Button>
          </form>
        </div>
      )}
    />
  );
}
