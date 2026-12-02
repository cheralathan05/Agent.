import { afterEach, beforeEach, describe, expect, it, rs } from "@rstest/core";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createContext, type ReactNode } from "react";

const router = { push: rs.fn(), replace: rs.fn() };
const applyUser = rs.fn();
const triggerEntryAnimation = rs.fn();
let searchParams = new URLSearchParams();

rs.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/login",
  useSearchParams: () => searchParams,
}));
rs.mock("next-themes", () => ({
  useTheme: () => ({ theme: "dark", resolvedTheme: "dark" }),
}));
rs.mock("@/components/ui/flickering-grid", () => ({
  FlickeringGrid: () => null,
}));
rs.mock("@/components/monolith-entry-animation", () => ({
  useEntryAnimation: () => ({ triggerEntryAnimation }),
}));
rs.mock("@/core/auth/AuthProvider", () => ({
  AuthDisabledContext: createContext(false),
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => ({
    user: null,
    isAuthenticated: false,
    isLoading: false,
    logout: rs.fn(),
    refreshUser: rs.fn(),
    applyUser,
  }),
}));
rs.mock("@/core/i18n/hooks", () => ({ useI18n: () => ({ t: enUS }) }));

import AuthCallbackPage from "@/app/(auth)/auth/callback/page";
import LoginPage from "@/app/(auth)/login/page";
import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import { saveRememberLoginPreference } from "@/core/auth/remember-login";
import { enUS } from "@/core/i18n/locales/en-US";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("Continue with Google UI and callback flow", () => {
  beforeEach(() => {
    searchParams = new URLSearchParams();
    localStorage.clear();
    router.push.mockReset();
    router.replace.mockReset();
    applyUser.mockReset();
    triggerEntryAnimation.mockReset();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    rs.unstubAllGlobals();
  });

  it("renders GoogleAuthButton in idle and connecting states", () => {
    const onClick = rs.fn();
    const { rerender } = render(
      <GoogleAuthButton
        label={enUS.login.continueWithGoogle}
        connectingLabel={enUS.login.connectingGoogle}
        onClick={onClick}
      />,
    );

    const button = screen.getByTestId("google-auth-btn");
    expect(button.textContent).toContain("Continue with Google");
    expect(button.getAttribute("aria-busy")).toBe("false");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <GoogleAuthButton
        label={enUS.login.continueWithGoogle}
        connectingLabel={enUS.login.connectingGoogle}
        isConnecting
        onClick={onClick}
      />,
    );
    expect(button.textContent).toContain("Connecting to Google...");
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it("redirects to Google OAuth with safe next and remember_me when configured", async () => {
    searchParams = new URLSearchParams({ next: "/workspace/chats/t1" });
    saveRememberLoginPreference({
      email: "keep@example.com",
      rememberMe: true,
    });

    const originalLocation = window.location;
    const assignedUrls: string[] = [];
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        ...originalLocation,
        get href() {
          return originalLocation.href;
        },
        set href(url: string) {
          assignedUrls.push(url);
        },
      },
    });

    rs.stubGlobal(
      "fetch",
      rs.fn(async (input: string) => {
        if (input === "/api/v1/auth/setup-status") {
          return jsonResponse({ needs_setup: false, registration_enabled: true });
        }
        if (input === "/api/v1/auth/providers") {
          return jsonResponse({
            providers: [{ id: "google", display_name: "Google", type: "oidc" }],
          });
        }
        if (input === "/api/v1/auth/oauth/google/config") {
          return jsonResponse({
            enabled: true,
            provider_id: "google",
            display_name: "Google",
            client_id: "cid.apps.googleusercontent.com",
            redirect_flow_enabled: true,
            one_tap_enabled: false,
            hosted_domain: null,
          });
        }
        throw new Error(`Unexpected fetch: ${input}`);
      }),
    );

    try {
      render(<LoginPage />);
      const googleBtn = await screen.findByTestId("google-auth-btn");
      await waitFor(() =>
        expect(globalThis.fetch).toHaveBeenCalledWith(
          "/api/v1/auth/providers",
          expect.anything(),
        ),
      );
      fireEvent.click(googleBtn);

      await waitFor(() =>
        expect(assignedUrls).toContain(
          "/api/v1/auth/oauth/google?next=%2Fworkspace%2Fchats%2Ft1&remember_me=true",
        ),
      );
      expect(localStorage.getItem("luminaai.auth.remembered_email")).toBe(
        "keep@example.com",
      );
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: originalLocation,
      });
    }
  });

  it("shows localized not-configured notice when Google OAuth is absent", async () => {
    rs.stubGlobal(
      "fetch",
      rs.fn(async (input: string) => {
        if (input === "/api/v1/auth/setup-status") {
          return jsonResponse({ needs_setup: false, registration_enabled: true });
        }
        if (input === "/api/v1/auth/providers") {
          return jsonResponse({ providers: [] });
        }
        if (input === "/api/v1/auth/oauth/google/config") {
          return jsonResponse({
            enabled: false,
            provider_id: "google",
            display_name: "Google",
            client_id: null,
            redirect_flow_enabled: false,
            one_tap_enabled: false,
            hosted_domain: null,
          });
        }
        throw new Error(`Unexpected fetch: ${input}`);
      }),
    );

    render(<LoginPage />);
    const googleBtn = await screen.findByTestId("google-auth-btn");
    fireEvent.click(googleBtn);

    expect(
      await screen.findByText(enUS.login.googleNotConfigured),
    ).toBeTruthy();
  });

  it("shows gateway unavailable notice when providers endpoint fails", async () => {
    rs.stubGlobal(
      "fetch",
      rs.fn(async (input: string) => {
        if (input === "/api/v1/auth/setup-status") {
          return jsonResponse({ needs_setup: false, registration_enabled: true });
        }
        if (input === "/api/v1/auth/providers") {
          return jsonResponse({ detail: "offline" }, 503);
        }
        throw new Error(`Unexpected fetch: ${input}`);
      }),
    );

    render(<LoginPage />);
    const googleBtn = await screen.findByTestId("google-auth-btn");
    fireEvent.click(googleBtn);

    expect(await screen.findByText(enUS.login.googleUnavailable)).toBeTruthy();
  });

  it("AuthCallbackPage applies authenticated Google user and redirects to next", async () => {
    searchParams = new URLSearchParams({ next: "/workspace/chats/abc" });
    const googleUser = {
      id: "u-google-1",
      email: "user@gmail.com",
      system_role: "user",
      needs_setup: false,
      oauth_provider: "google",
    };

    rs.stubGlobal(
      "fetch",
      rs.fn(async () => jsonResponse(googleUser)),
    );

    render(<AuthCallbackPage />);

    await waitFor(() => expect(applyUser).toHaveBeenCalledWith(googleUser));
    await waitFor(
      () => expect(router.replace).toHaveBeenCalledWith("/workspace/chats/abc"),
      { timeout: 1500 },
    );
  });

  it("AuthCallbackPage maps disabled account 401 to account_disabled login error", async () => {
    rs.stubGlobal(
      "fetch",
      rs.fn(async () =>
        jsonResponse(
          { detail: { code: "account_disabled", message: "Disabled" } },
          401,
        ),
      ),
    );

    render(<AuthCallbackPage />);

    await waitFor(
      () =>
        expect(router.replace).toHaveBeenCalledWith(
          "/login?error=account_disabled",
        ),
      { timeout: 2500 },
    );
  });
});
