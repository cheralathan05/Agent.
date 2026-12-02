import { AUTH_REQUEST_TIMEOUT_MS } from "./constants";
import { resolveAuthNextPath } from "./next-path";
import { parseAuthError } from "./types";

export interface SsoProvider {
  id: string;
  display_name: string;
  type: string;
}

export interface ProvidersFetchResult {
  providers: SsoProvider[];
  reachable: boolean;
}

export interface GooglePublicConfig {
  enabled: boolean;
  provider_id: string;
  display_name: string;
  client_id: string | null;
  redirect_flow_enabled: boolean;
  one_tap_enabled: boolean;
  hosted_domain: string | null;
}

export type GoogleTokenAuthResult =
  | { ok: true; needsSetup: boolean }
  | {
      ok: false;
      errorCode:
        | "account_disabled"
        | "sso_account_exists"
        | "sso_not_allowed"
        | "rate_limited"
        | "sso_failed"
        | "network_error";
      message: string;
    };

export interface GoogleCredentialResponse {
  credential?: string;
  select_by?: string;
}

export interface GooglePromptNotification {
  isNotDisplayed?: () => boolean;
  isSkippedMoment?: () => boolean;
  isDismissedMoment?: () => boolean;
  getNotDisplayedReason?: () => string;
  getSkippedReason?: () => string;
  getDismissedReason?: () => string;
}

export interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    ux_mode?: "popup" | "redirect";
    hd?: string;
  }) => void;
  prompt: (
    momentListener?: (notification: GooglePromptNotification) => void,
  ) => void;
  cancel: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

const GIS_SCRIPT_URL = "https://accounts.google.com/gsi/client";
const GIS_SCRIPT_TIMEOUT_MS = 6000;

let gisScriptPromise: Promise<GoogleAccountsId | null> | null = null;

/** Match the configured Google OIDC provider entry returned by `/api/v1/auth/providers`. */
export function findGoogleProvider(
  providers: readonly SsoProvider[],
): SsoProvider | undefined {
  return providers.find(
    (provider) =>
      provider.id.toLowerCase() === "google" ||
      provider.id.toLowerCase().includes("google") ||
      provider.display_name.toLowerCase().includes("google"),
  );
}

/** Partition SSO providers into the dedicated Google entry and all other providers. */
export function splitSsoProviders(providers: readonly SsoProvider[]): {
  googleProvider: SsoProvider | undefined;
  otherProviders: SsoProvider[];
} {
  const googleProvider = findGoogleProvider(providers);
  return {
    googleProvider,
    otherProviders: providers.filter((provider) => provider !== googleProvider),
  };
}

/** Build a safe relative URL for initiating server-side OIDC login or account linking. */
export function buildOAuthStartUrl({
  providerId,
  nextPath,
  rememberMe,
  intent = "login",
}: {
  providerId: string;
  nextPath?: string | null;
  rememberMe: boolean;
  intent?: "login" | "link";
}): string {
  const safeNext = resolveAuthNextPath(nextPath);
  const base = `/api/v1/auth/oauth/${encodeURIComponent(providerId)}?next=${encodeURIComponent(safeNext)}&remember_me=${String(rememberMe)}`;
  return intent === "link" ? `${base}&intent=link` : base;
}

/** Fetch enabled SSO providers from the Gateway with timeout and reachability tracking. */
export async function fetchAuthProviders(
  signal?: AbortSignal,
): Promise<ProvidersFetchResult> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    AUTH_REQUEST_TIMEOUT_MS,
  );
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const response = await fetch("/api/v1/auth/providers", {
      cache: "no-store",
      credentials: "include",
      signal: controller.signal,
    });
    if (!response.ok) {
      return { providers: [], reachable: false };
    }
    const data = (await response.json()) as { providers?: unknown };
    const providers = Array.isArray(data.providers)
      ? data.providers.filter(
          (item): item is SsoProvider =>
            typeof item === "object" &&
            item !== null &&
            typeof (item as SsoProvider).id === "string" &&
            typeof (item as SsoProvider).display_name === "string" &&
            typeof (item as SsoProvider).type === "string",
        )
      : [];
    return { providers, reachable: true };
  } catch {
    return { providers: [], reachable: false };
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
  }
}

/** Fetch safe public Google Sign-In configuration from the Gateway. */
export async function fetchGoogleClientConfig(
  signal?: AbortSignal,
): Promise<GooglePublicConfig | null> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    AUTH_REQUEST_TIMEOUT_MS,
  );
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const response = await fetch("/api/v1/auth/oauth/google/config", {
      cache: "no-store",
      credentials: "include",
      signal: controller.signal,
    });
    if (!response.ok) {
      return null;
    }
    const data = (await response.json()) as Partial<GooglePublicConfig>;
    if (typeof data.enabled !== "boolean") {
      return null;
    }
    return {
      enabled: data.enabled,
      provider_id: data.provider_id ?? "google",
      display_name: data.display_name ?? "Google",
      client_id: data.client_id ?? null,
      redirect_flow_enabled: Boolean(data.redirect_flow_enabled),
      one_tap_enabled: Boolean(data.one_tap_enabled),
      hosted_domain: data.hosted_domain ?? null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
  }
}

/** Exchange a Google Identity Services ID token for a Gateway session cookie. */
export async function loginWithGoogleIdToken({
  idToken,
  rememberMe,
}: {
  idToken: string;
  rememberMe: boolean;
}): Promise<GoogleTokenAuthResult> {
  try {
    const response = await fetch("/api/v1/auth/oauth/google/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ id_token: idToken, remember_me: rememberMe }),
    });

    if (response.ok) {
      const data = (await response.json()) as { needs_setup?: boolean };
      return { ok: true, needsSetup: Boolean(data.needs_setup) };
    }

    if (response.status === 429) {
      return {
        ok: false,
        errorCode: "rate_limited",
        message: "Too many login attempts. Try again later.",
      };
    }

    const payload = await response.json().catch(() => null);
    const parsed = parseAuthError(payload);

    if (parsed.code === "account_disabled") {
      return {
        ok: false,
        errorCode: "account_disabled",
        message: parsed.message,
      };
    }
    if (
      response.status === 409 ||
      parsed.code === "email_already_exists"
    ) {
      return {
        ok: false,
        errorCode: "sso_account_exists",
        message: parsed.message,
      };
    }
    if (response.status === 403) {
      return {
        ok: false,
        errorCode: "sso_not_allowed",
        message: parsed.message,
      };
    }

    return {
      ok: false,
      errorCode: "sso_failed",
      message: parsed.message,
    };
  } catch {
    return {
      ok: false,
      errorCode: "network_error",
      message: "Network error. Please try again.",
    };
  }
}

/** Idempotently load Google Identity Services (`accounts.google.com/gsi/client`). */
export function loadGoogleIdentityScript(): Promise<GoogleAccountsId | null> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve(null);
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google.accounts.id);
  }
  if (gisScriptPromise) {
    return gisScriptPromise;
  }

  gisScriptPromise = new Promise<GoogleAccountsId | null>((resolve) => {
    let settled = false;
    const finish = (value: GoogleAccountsId | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (!value) {
        gisScriptPromise = null;
      }
      resolve(value);
    };

    const timer = window.setTimeout(() => finish(null), GIS_SCRIPT_TIMEOUT_MS);
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`,
    );
    if (existing) {
      existing.addEventListener(
        "load",
        () => finish(window.google?.accounts?.id ?? null),
        { once: true },
      );
      existing.addEventListener("error", () => finish(null), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => finish(window.google?.accounts?.id ?? null);
    script.onerror = () => finish(null);
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

/** Format an OAuth provider identifier for display (e.g. `google` -> `Google`). */
export function formatOAuthProviderName(
  provider: string | null | undefined,
): string {
  if (!provider) return "";
  const normalized = provider.trim().toLowerCase();
  if (normalized === "google") return "Google";
  if (normalized === "github") return "GitHub";
  if (normalized === "keycloak") return "Keycloak";
  if (normalized === "azure" || normalized === "entra") return "Microsoft";
  return provider.charAt(0).toUpperCase() + provider.slice(1);
}
