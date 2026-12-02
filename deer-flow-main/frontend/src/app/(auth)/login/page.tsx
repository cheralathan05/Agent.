"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useContext, useEffect, useState } from "react";

import { MonolithAuthPortalView } from "@/components/auth/monolith-auth-view";
import { useEntryAnimation } from "@/components/monolith-entry-animation";
import { AuthDisabledContext, useAuth } from "@/core/auth/AuthProvider";
import { resolveAuthNextPath } from "@/core/auth/next-path";
import { useI18n } from "@/core/i18n/hooks";
import type { Translations } from "@/core/i18n/locales/types";

/** The message for a `?error=` code, or the generic failure. */
function loginErrorMessage(t: Translations, code: string) {
  return Object.hasOwn(t.login.errors, code)
    ? t.login.errors[code as keyof typeof t.login.errors]
    : t.login.authFailed;
}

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

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated } = useAuth();
  const { t } = useI18n();
  const { triggerEntryAnimation } = useEntryAnimation();
  const [skipAnimation, setSkipAnimation] = useState<boolean>(isTestRunnerSync);

  useEffect(() => {
    if (isAutomatedOrReducedMotionClient()) {
      setSkipAnimation(true);
    }
  }, []);

  const errorParam = searchParams.get("error");
  const ssrDisabled = useContext(AuthDisabledContext);
  const initialError = errorParam
    ? loginErrorMessage(t, errorParam)
    : ssrDisabled
      ? t.login.errors.account_disabled
      : "";

  const nextParam = searchParams.get("next");
  const redirectPath = resolveAuthNextPath(nextParam);

  useEffect(() => {
    if (isAuthenticated) {
      router.replace(redirectPath);
    }
  }, [isAuthenticated, redirectPath, router]);

  if (isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#040507]">
        <p className="font-mono text-sm text-zinc-400">{t.login.pleaseWait}</p>
      </div>
    );
  }

  return (
    <MonolithAuthPortalView
      redirectPath={redirectPath}
      initialError={initialError}
      skipAnimation={skipAnimation}
      onExitToSite={() => router.push("/")}
      onAuthSuccess={(authMode, targetPath) => {
        triggerEntryAnimation(authMode);
        router.push(targetPath);
      }}
    />
  );
}
