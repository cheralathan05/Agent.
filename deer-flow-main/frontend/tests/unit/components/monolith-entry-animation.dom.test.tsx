import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  rstest,
} from "@rstest/core";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";

import {
  EntryAnimationProvider,
  useEntryAnimation,
} from "@/components/monolith-entry-animation";

let mockPathname = "/";

rstest.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
}));

function TriggerHarness() {
  const { triggerEntryAnimation, isPlaying } = useEntryAnimation();
  return (
    <div>
      <span data-testid="playing-state">{String(isPlaying)}</span>
      <button type="button" onClick={() => triggerEntryAnimation("signin")}>
        Trigger Signin
      </button>
      <button type="button" onClick={() => triggerEntryAnimation("signup")}>
        Trigger Signup
      </button>
    </div>
  );
}

beforeEach(() => {
  mockPathname = "/login";
  sessionStorage.clear();
  Object.defineProperty(navigator, "webdriver", {
    configurable: true,
    value: false,
  });
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
});

describe("EntryAnimationProvider", () => {
  it("does not auto-play at startup on '/' or '/workspace' before login/signup", () => {
    mockPathname = "/";
    render(
      <EntryAnimationProvider>
        <TriggerHarness />
      </EntryAnimationProvider>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();

    cleanup();
    mockPathname = "/workspace/chats/new";
    render(
      <EntryAnimationProvider>
        <TriggerHarness />
      </EntryAnimationProvider>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not auto-play on '/login', and plays Stage 1 & Stage 2 after signin and signup triggers", () => {
    mockPathname = "/login";
    render(
      <EntryAnimationProvider>
        <TriggerHarness />
      </EntryAnimationProvider>,
    );

    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Trigger Signin" }));
    expect(
      screen.getByRole("dialog", { name: /LuminaAI entry sequence/i }),
    ).toBeTruthy();
    expect(screen.getByTestId("monolith-tunnel-stage")).toBeTruthy();
    expect(screen.getByText(/Signing in to LuminaAI/i)).toBeTruthy();
    expect(screen.getByText("SESSION")).toBeTruthy();
    expect(screen.getByText("VERIFIED")).toBeTruthy();
    expect(screen.getAllByRole("img").length).toBe(10);

    fireEvent.click(screen.getByRole("button", { name: "Trigger Signup" }));
    expect(screen.getByText(/Welcome to LuminaAI/i)).toBeTruthy();
    expect(screen.getByText("ACCOUNT")).toBeTruthy();
    expect(screen.getByText("CREATED")).toBeTruthy();
  });

  it("does not render a bottom Skip bar and dismisses on Escape", async () => {
    mockPathname = "/workspace/chats/new";
    render(
      <EntryAnimationProvider>
        <TriggerHarness />
      </EntryAnimationProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Trigger Signin" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
