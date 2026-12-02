import { afterEach, beforeEach, describe, expect, it, rs } from "@rstest/core";

import {
  buildOAuthStartUrl,
  fetchAuthProviders,
  fetchGoogleClientConfig,
  findGoogleProvider,
  formatOAuthProviderName,
  loginWithGoogleIdToken,
  splitSsoProviders,
} from "@/core/auth/google-oauth";
import {
  loadRememberLoginPreference,
  saveRememberLoginPreference,
  saveRememberSessionPreference,
} from "@/core/auth/remember-login";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function makeStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: rs.fn((key: string) => values.get(key) ?? null),
    setItem: rs.fn((key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: rs.fn((key: string) => {
      values.delete(key);
    }),
    clear: rs.fn(() => {
      values.clear();
    }),
    values,
  };
}

describe("google-oauth business logic", () => {
  beforeEach(() => {
    rs.stubGlobal("localStorage", makeStorage());
  });

  afterEach(() => {
    rs.unstubAllGlobals();
  });

  it("identifies and partitions the Google provider from other SSO providers", () => {
    const providers = [
      { id: "okta", display_name: "Okta", type: "oidc" },
      { id: "google", display_name: "Google", type: "oidc" },
      { id: "keycloak", display_name: "Keycloak", type: "oidc" },
    ];
    expect(findGoogleProvider(providers)?.id).toBe("google");
    const { googleProvider, otherProviders } = splitSsoProviders(providers);
    expect(googleProvider?.id).toBe("google");
    expect(otherProviders.map((p) => p.id)).toEqual(["okta", "keycloak"]);
  });

  it("builds safe OAuth start URLs and rejects open redirects", () => {
    expect(
      buildOAuthStartUrl({
        providerId: "google",
        nextPath: "/workspace/chats/1?tab=files#m2",
        rememberMe: true,
      }),
    ).toBe(
      "/api/v1/auth/oauth/google?next=%2Fworkspace%2Fchats%2F1%3Ftab%3Dfiles%23m2&remember_me=true",
    );

    expect(
      buildOAuthStartUrl({
        providerId: "google",
        nextPath: "//evil.example/phish",
        rememberMe: false,
      }),
    ).toBe("/api/v1/auth/oauth/google?next=%2Fworkspace&remember_me=false");

    expect(
      buildOAuthStartUrl({
        providerId: "google",
        nextPath: "/workspace",
        rememberMe: true,
        intent: "link",
      }),
    ).toBe("/api/v1/auth/oauth/google?next=%2Fworkspace&remember_me=true&intent=link");
  });

  it("distinguishes reachable empty providers from gateway failures", async () => {
    rs.stubGlobal(
      "fetch",
      rs.fn(async () => jsonResponse({ providers: [] })),
    );
    const ok = await fetchAuthProviders();
    expect(ok).toEqual({ providers: [], reachable: true });

    rs.stubGlobal(
      "fetch",
      rs.fn(async () => jsonResponse({ detail: "down" }, 503)),
    );
    const down = await fetchAuthProviders();
    expect(down).toEqual({ providers: [], reachable: false });
  });

  it("fetches public Google client config safely", async () => {
    rs.stubGlobal(
      "fetch",
      rs.fn(async () =>
        jsonResponse({
          enabled: true,
          provider_id: "google",
          display_name: "Google",
          client_id: "abc.apps.googleusercontent.com",
          redirect_flow_enabled: true,
          one_tap_enabled: false,
          hosted_domain: "acme.com",
        }),
      ),
    );
    const cfg = await fetchGoogleClientConfig();
    expect(cfg?.client_id).toBe("abc.apps.googleusercontent.com");
    expect(cfg?.hosted_domain).toBe("acme.com");
  });

  it("maps Google ID token login responses and error codes", async () => {
    rs.stubGlobal(
      "fetch",
      rs.fn(async () => jsonResponse({ expires_in: 604800, needs_setup: false })),
    );
    expect(
      await loginWithGoogleIdToken({ idToken: "id.jwt.token", rememberMe: true }),
    ).toEqual({ ok: true, needsSetup: false });

    rs.stubGlobal(
      "fetch",
      rs.fn(async () =>
        jsonResponse(
          { detail: { code: "account_disabled", message: "Disabled" } },
          403,
        ),
      ),
    );
    expect(
      await loginWithGoogleIdToken({ idToken: "id.jwt.token", rememberMe: true }),
    ).toMatchObject({ ok: false, errorCode: "account_disabled" });

    rs.stubGlobal(
      "fetch",
      rs.fn(async () =>
        jsonResponse(
          { detail: { code: "email_already_exists", message: "Exists" } },
          409,
        ),
      ),
    );
    expect(
      await loginWithGoogleIdToken({ idToken: "id.jwt.token", rememberMe: true }),
    ).toMatchObject({ ok: false, errorCode: "sso_account_exists" });
  });

  it("preserves remembered email when saving remember-me flag for Google SSO", () => {
    saveRememberLoginPreference({
      email: "user@example.com",
      rememberMe: true,
    });
    saveRememberSessionPreference(true);
    expect(loadRememberLoginPreference()).toEqual({
      email: "user@example.com",
      rememberMe: true,
    });

    saveRememberSessionPreference(false);
    expect(loadRememberLoginPreference()).toEqual({
      email: "",
      rememberMe: false,
    });
  });

  it("formats OAuth provider display names", () => {
    expect(formatOAuthProviderName("google")).toBe("Google");
    expect(formatOAuthProviderName("github")).toBe("GitHub");
    expect(formatOAuthProviderName("keycloak")).toBe("Keycloak");
    expect(formatOAuthProviderName(null)).toBe("");
  });
});
