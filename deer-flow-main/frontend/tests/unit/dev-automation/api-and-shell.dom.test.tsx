import { afterEach, describe, expect, it, rstest } from "@rstest/core";
import { cleanup, render, screen } from "@testing-library/react";

import {
  GitDiffViewer,
  LiveTerminalPanel,
  StatusBadge,
} from "@/components/automation/automation-shell";
import { devAutomationApi } from "@/core/dev-automation/api";

const fetchMock = rstest.fn();

rstest.mock("@/core/api/fetcher", () => ({
  fetch: (...args: unknown[]) => fetchMock(...args),
}));

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
});

describe("MONOLITH Developer Automation UI & API client", () => {
  it("calls gateway endpoints using shared CSRF/credential fetcher", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        counts: {
          projects_active: 2,
          devices_total: 1,
          devices_online: 1,
          automations_enabled: 1,
          workflows_total: 1,
          executions_total: 4,
          pending_approvals: 0,
          unread_notifications: 0,
        },
        github: { connected: false, username: null, oauth_configured: false },
        devices: [],
        projects: [],
        recent_executions: [],
      }),
    });

    const overview = await devAutomationApi.getOverview();
    expect(overview.counts.projects_active).toBe(2);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/dev-automation/overview",
      expect.objectContaining({
        headers: expect.objectContaining({
          "Content-Type": "application/json",
        }),
      }),
    );
  });

  it("renders status badges, terminal output, and unified git diffs", () => {
    render(
      <div>
        <StatusBadge status="succeeded" />
        <StatusBadge status="awaiting_approval" />
        <LiveTerminalPanel
          title="Pytest"
          command="pytest -q"
          output="2 passed in 0.14s"
          status="succeeded"
        />
        <GitDiffViewer
          diff={"diff --git a/app.py b/app.py\n@@ -1 +1 @@\n-old\n+new"}
        />
      </div>,
    );

    expect(screen.getAllByText(/succeeded/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/awaiting approval/i)).toBeTruthy();
    expect(screen.getByText("$ pytest -q")).toBeTruthy();
    expect(screen.getByText("2 passed in 0.14s")).toBeTruthy();
    expect(screen.getByText("+new")).toBeTruthy();
  });
});
