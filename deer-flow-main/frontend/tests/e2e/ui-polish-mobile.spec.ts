import { expect, test } from "@playwright/test";

import { MOCK_THREAD_ID, mockLangGraphAPI } from "./utils/mock-api";

test.describe("UI polish mobile regressions", () => {
  test("workspace exposes mobile sidebar navigation from the chat header", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    mockLangGraphAPI(page);

    await page.goto("/workspace/chats/new");

    await page.getByRole("button", { name: /toggle sidebar/i }).click();

    await expect(page.getByRole("link", { name: /new chat/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /agents/i })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(375);
  });

  test("mobile artifacts open in a drawer without horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    mockLangGraphAPI(page, {
      threads: [
        {
          thread_id: MOCK_THREAD_ID,
          title: "Thread with artifact",
          artifacts: ["reports/mobile-summary.md"],
        },
      ],
    });

    await page.goto(`/workspace/chats/${MOCK_THREAD_ID}`);
    await page.getByTestId("artifact-trigger").click();

    await expect(
      page.getByRole("dialog", { name: /artifacts/i }),
    ).toBeVisible();
    await expect(page.getByText("mobile-summary.md")).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(375);
  });

  test("global focus ring tokens are visible in light and dark themes", async ({
    page,
  }) => {
    mockLangGraphAPI(page);
    await page.goto("/workspace/chats/new");

    const readRing = () =>
      page.evaluate(() =>
        getComputedStyle(document.documentElement)
          .getPropertyValue("--ring")
          .trim(),
      );

    await page.evaluate(() =>
      document.documentElement.classList.remove("dark"),
    );
    const lightRing = await readRing();
    expect(lightRing).not.toBe("transparent");
    expect(lightRing).not.toBe("");

    await page.evaluate(() => document.documentElement.classList.add("dark"));
    const darkRing = await readRing();
    expect(darkRing).not.toBe("transparent");
    expect(darkRing).not.toBe("");

    // The two themes must resolve to different ring tokens, otherwise the test
    // would pass trivially if <html> were stuck in one mode.
    expect(darkRing).not.toBe(lightRing);
  });

  test("settings dialog renders horizontal tabs and visible content on phone", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    mockLangGraphAPI(page);

    await page.goto("/workspace/chats/new?settings=appearance");

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    const accountTab = dialog.getByRole("button", { name: /account/i });
    await expect(accountTab).toBeVisible();
    await accountTab.click();

    await expect(dialog.getByText("default@test.local")).toBeVisible();
    const dialogBox = await dialog.boundingBox();
    expect(dialogBox).not.toBeNull();
    expect(dialogBox!.width).toBeLessThanOrEqual(375);
    expect(dialogBox!.height).toBeLessThanOrEqual(812);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(375);
  });

  test("landing mobile menu trigger remains visible between 640px and 767px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 700, height: 800 });
    await page.goto("/");

    const openMenu = page.getByRole("button", { name: /open menu/i });
    await expect(openMenu).toBeVisible();
    await openMenu.click();

    const navDialog = page.getByRole("dialog");
    await expect(navDialog.getByRole("link", { name: "Homepage" })).toBeVisible();
    await expect(navDialog.getByRole("link", { name: "Workspace" })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(700);
  });

  test("workspace sub-pages expose mobile sidebar triggers without overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    mockLangGraphAPI(page);

    for (const route of [
      "/workspace/agents",
      "/workspace/chats",
      "/workspace/usage",
    ]) {
      await page.goto(route);
      await expect(
        page.getByRole("button", { name: /toggle sidebar/i }).first(),
      ).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(375);
    }
  });

  test("mobile chat composer exposes reasoning effort control for thinking models", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    mockLangGraphAPI(page);
    await page.route("**/api/models", (route) => {
      if (route.request().method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            models: [
              {
                name: "test-thinking-model",
                display_name: "Test Thinking",
                supports_thinking: true,
                supports_reasoning_effort: true,
                supports_vision: false,
              },
            ],
            token_usage: { enabled: false },
          }),
        });
      }
      return route.fallback();
    });

    await page.goto("/workspace/chats/new");

    const effortTrigger = page.getByRole("button", {
      name: /minimal|low|medium|high/i,
    });
    await expect(effortTrigger.first()).toBeVisible();
    await effortTrigger.first().click();

    await expect(
      page.getByRole("menuitem", { name: /full-dimensional logic deduction/i }),
    ).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(375);
  });
});
