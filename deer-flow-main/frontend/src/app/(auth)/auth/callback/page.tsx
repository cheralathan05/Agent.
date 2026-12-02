"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { useEntryAnimation } from "@/components/monolith-entry-animation";
import { useAuth } from "@/core/auth/AuthProvider";
import { resolveAuthNextPath } from "@/core/auth/next-path";
import { parseAuthError, userSchema } from "@/core/auth/types";
import { useI18n } from "@/core/i18n/hooks";

export default function AuthCallbackPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { applyUser } = useAuth();
  const { t } = useI18n();
  const { triggerEntryAnimation } = useEntryAnimation();
  const [status, setStatus] = useState<"loading" | "success" | "error">(
    "loading",
  );
  const calledRef = useRef(false);

  const doAuthCheck = useCallback(async () => {
    if (calledRef.current) return;
    calledRef.current = true;

    const errorParam = searchParams.get("error");
    if (errorParam) {
      setStatus("error");
      setTimeout(
        () =>
          router.replace(`/login?error=${encodeURIComponent(errorParam)}`),
        800,
      );
      return;
    }

    const next = resolveAuthNextPath(searchParams.get("next"));

    try {
      const res = await fetch("/api/v1/auth/me", {
        credentials: "include",
        cache: "no-store",
      });

      if (res.ok) {
        const data: unknown = await res.json().catch(() => null);
        const parsed = userSchema.safeParse(data);
        if (parsed.success) {
          applyUser?.(parsed.data);
          const target = parsed.data.needs_setup ? "/setup" : next;
          setStatus("success");
          triggerEntryAnimation("signin");
          setTimeout(() => router.replace(target), 150);
          return;
        }
        setStatus("success");
        triggerEntryAnimation("signin");
        setTimeout(() => router.replace(next), 150);
        return;
      }

      const errorBody: unknown = await res.json().catch(() => null);
      const authError = parseAuthError(errorBody);
      const errorCode =
        authError.code === "account_disabled"
          ? "account_disabled"
          : "sso_failed";

      setStatus("error");
      setTimeout(() => router.replace(`/login?error=${errorCode}`), 1500);
    } catch {
      setStatus("error");
      setTimeout(() => router.replace("/login?error=sso_failed"), 1500);
    }
  }, [applyUser, searchParams, router, triggerEntryAnimation]);

  useEffect(() => {
    void doAuthCheck();
  }, [doAuthCheck]);

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-[#040507] px-4 text-white">
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center shadow-2xl backdrop-blur-xl">
        {status === "loading" && (
          <>
            <div className="mx-auto mb-4 flex items-center justify-center gap-1.5">
              <span className="size-2 animate-bounce rounded-full bg-[#4285F4] [animation-delay:-0.3s]" />
              <span className="size-2 animate-bounce rounded-full bg-[#EA4335] [animation-delay:-0.15s]" />
              <span className="size-2 animate-bounce rounded-full bg-[#FBBC05]" />
              <span className="size-2 animate-bounce rounded-full bg-[#34A853] [animation-delay:0.15s]" />
            </div>
            <p className="font-mono text-sm text-zinc-300">
              {t.login.signingIn}
            </p>
          </>
        )}
        {status === "success" && (
          <p className="font-mono text-sm text-zinc-300">
            {t.login.redirecting}
          </p>
        )}
        {status === "error" && (
          <div className="space-y-3">
            <p className="text-sm text-red-400">{t.login.callbackFailed}</p>
            <Link
              href="/login"
              className="inline-block text-xs text-zinc-400 underline underline-offset-4 hover:text-white"
            >
              {t.login.backToLogin}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
