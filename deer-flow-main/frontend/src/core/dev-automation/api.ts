import { fetch } from "@/core/api/fetcher";

import type {
  DevApprovalRequest,
  DevAuditLog,
  DevAutomation,
  DevDevice,
  DevExecution,
  DevGitConfig,
  DevGitHubConnection,
  DevGitHubRepository,
  DevNotification,
  DevPairingResult,
  DevProject,
  DevWorkflow,
  DevWorkflowStep,
  GitBranchInfo,
  GitCommitItem,
  GitStatusResponse,
  OverviewResponse,
  WorkflowEdge,
  WorkflowNode,
} from "./types";

const BASE = "/api/dev-automation";

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") {
        message = data.detail;
      } else if (typeof data?.detail?.message === "string") {
        message = data.detail.message;
      } else if (typeof data?.message === "string") {
        message = data.message;
      }
    } catch {
      // Ignore parse errors
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const devAutomationApi = {
  getOverview: () => apiJson<OverviewResponse>("/overview"),

  // Devices
  listDevices: () => apiJson<{ devices: DevDevice[] }>("/devices"),
  connectLocalHost: () =>
    apiJson<{ device: DevDevice }>("/devices/connect-local-host", {
      method: "POST",
    }),
  createPairingCode: (deviceName: string) =>
    apiJson<DevPairingResult>("/devices/pair", {
      method: "POST",
      body: JSON.stringify({ device_name: deviceName }),
    }),
  rotateDeviceToken: (deviceId: string) =>
    apiJson<{
      device: DevDevice;
      device_token: string;
      token_expires_at: string;
    }>(`/devices/${deviceId}/rotate-token`, { method: "POST" }),
  deleteDevice: (deviceId: string) =>
    apiJson<{ deleted: boolean }>(`/devices/${deviceId}`, { method: "DELETE" }),
  browseDirectories: (deviceId: string, path = "") =>
    apiJson<{
      current_path: string;
      parent_path: string | null;
      entries: Array<{ name: string; path: string; is_git_repo: boolean }>;
    }>(`/devices/${deviceId}/browse`, {
      method: "POST",
      body: JSON.stringify({ path }),
    }),

  // Projects
  listProjects: (params?: {
    status?: string;
    search?: string;
    language?: string;
    sort?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.search) qs.set("search", params.search);
    if (params?.language) qs.set("language", params.language);
    if (params?.sort) qs.set("sort", params.sort);
    const query = qs.toString();
    return apiJson<{ projects: DevProject[] }>(
      `/projects${query ? `?${query}` : ""}`,
    );
  },
  registerProject: (payload: {
    local_path: string;
    device_id?: string | null;
    display_name?: string;
  }) =>
    apiJson<{ project: DevProject }>("/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getProjectDetail: (projectId: string) =>
    apiJson<{
      project: DevProject;
      git_config: DevGitConfig | null;
      automations: DevAutomation[];
      workflows: DevWorkflow[];
      executions: DevExecution[];
      github_repository: DevGitHubRepository | null;
    }>(`/projects/${projectId}`),
  updateProject: (
    projectId: string,
    payload: { display_name?: string; status?: "active" | "archived" },
  ) =>
    apiJson<{ project: DevProject }>(`/projects/${projectId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteProject: (projectId: string) =>
    apiJson<{ deleted: boolean }>(`/projects/${projectId}`, {
      method: "DELETE",
    }),
  refreshProject: (projectId: string) =>
    apiJson<{ project: DevProject }>(`/projects/${projectId}/refresh`, {
      method: "POST",
    }),
  openProjectTool: (
    projectId: string,
    target: "vscode" | "folder" | "terminal",
  ) =>
    apiJson<{ launched: string; path: string }>(`/projects/${projectId}/open`, {
      method: "POST",
      body: JSON.stringify({ target }),
    }),
  updateGitConfig: (projectId: string, payload: Partial<DevGitConfig>) =>
    apiJson<{ git_config: DevGitConfig }>(`/projects/${projectId}/git-config`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // Git
  getGitStatus: (projectId: string) =>
    apiJson<GitStatusResponse>(`/projects/${projectId}/git/status`),
  getGitDiff: (
    projectId: string,
    opts?: { file?: string; staged?: boolean },
  ) => {
    const qs = new URLSearchParams();
    if (opts?.file) qs.set("file", opts.file);
    if (opts?.staged) qs.set("staged", "true");
    const query = qs.toString();
    return apiJson<{ ok: boolean; diff: string; error?: string | null }>(
      `/projects/${projectId}/git/diff${query ? `?${query}` : ""}`,
    );
  },
  getGitBranches: (projectId: string) =>
    apiJson<{ branches: GitBranchInfo[] }>(
      `/projects/${projectId}/git/branches`,
    ),
  getGitLog: (projectId: string, limit = 30) =>
    apiJson<{ commits: GitCommitItem[] }>(
      `/projects/${projectId}/git/log?limit=${limit}`,
    ),
  getGitCommitDetail: (projectId: string, commitHash: string) =>
    apiJson<{ detail: string }>(
      `/projects/${projectId}/git/commit/${encodeURIComponent(commitHash)}`,
    ),
  compareBranches: (projectId: string, base: string, head: string) =>
    apiJson<{
      ok: boolean;
      diff_stat: string;
      commits: string[];
      error?: string;
    }>(
      `/projects/${projectId}/git/compare?base=${encodeURIComponent(base)}&head=${encodeURIComponent(head)}`,
    ),
  getGitRemotes: (projectId: string) =>
    apiJson<{
      remotes: Array<{ name: string; fetch?: string; push?: string }>;
    }>(`/projects/${projectId}/git/remotes`),
  gitStage: (projectId: string, files: string[]) =>
    apiJson<{ execution: DevExecution }>(`/projects/${projectId}/git/stage`, {
      method: "POST",
      body: JSON.stringify({ files }),
    }),
  gitUnstage: (projectId: string, files: string[]) =>
    apiJson<{ execution: DevExecution }>(`/projects/${projectId}/git/unstage`, {
      method: "POST",
      body: JSON.stringify({ files }),
    }),
  gitCommit: (projectId: string, message: string, files?: string[]) =>
    apiJson<{ execution: DevExecution; result?: { commit_hash?: string } }>(
      `/projects/${projectId}/git/commit`,
      {
        method: "POST",
        body: JSON.stringify({ message, files }),
      },
    ),
  gitPush: (projectId: string, remote = "origin", branch?: string) =>
    apiJson<{
      execution: DevExecution;
      approval?: DevApprovalRequest;
      requires_approval?: boolean;
    }>(`/projects/${projectId}/git/push`, {
      method: "POST",
      body: JSON.stringify({ remote, branch }),
    }),
  gitPull: (projectId: string, remote = "origin", branch?: string) =>
    apiJson<{ execution: DevExecution }>(`/projects/${projectId}/git/pull`, {
      method: "POST",
      body: JSON.stringify({ remote, branch }),
    }),
  gitFetch: (projectId: string, remote = "origin") =>
    apiJson<{ execution: DevExecution }>(`/projects/${projectId}/git/fetch`, {
      method: "POST",
      body: JSON.stringify({ remote }),
    }),
  gitCreateBranch: (projectId: string, name: string, checkout = true) =>
    apiJson<{ execution: DevExecution }>(
      `/projects/${projectId}/git/branches`,
      {
        method: "POST",
        body: JSON.stringify({ name, checkout }),
      },
    ),
  gitCheckout: (projectId: string, branch: string) =>
    apiJson<{ execution: DevExecution }>(
      `/projects/${projectId}/git/checkout`,
      {
        method: "POST",
        body: JSON.stringify({ branch }),
      },
    ),
  gitDeleteBranch: (projectId: string, branch: string, force = false) =>
    apiJson<{ execution: DevExecution }>(
      `/projects/${projectId}/git/branches/${encodeURIComponent(branch)}?force=${String(force)}`,
      { method: "DELETE" },
    ),
  gitAddRemote: (projectId: string, name: string, url: string) =>
    apiJson<{ execution: DevExecution }>(`/projects/${projectId}/git/remotes`, {
      method: "POST",
      body: JSON.stringify({ name, url }),
    }),

  // GitHub
  getGitHubStatus: () =>
    apiJson<{
      connection: DevGitHubConnection | null;
      oauth_configured: boolean;
    }>("/github/status"),
  startGitHubOAuth: () =>
    apiJson<{ authorize_url: string }>("/github/oauth/start"),
  connectGitHubToken: (accessToken: string) =>
    apiJson<{ connection: DevGitHubConnection }>("/github/connect-token", {
      method: "POST",
      body: JSON.stringify({ access_token: accessToken }),
    }),
  connectGitHubUsername: (username: string) =>
    apiJson<{ connection: DevGitHubConnection }>("/github/connect-username", {
      method: "POST",
      body: JSON.stringify({ username }),
    }),
  connectGitHubFromLocalAgent: () =>
    apiJson<{ connection: DevGitHubConnection }>(
      "/github/connect-local-agent",
      {
        method: "POST",
      },
    ),
  disconnectGitHub: () =>
    apiJson<{ disconnected: boolean }>("/github/connection", {
      method: "DELETE",
    }),
  listGitHubRepos: () =>
    apiJson<{ repositories: DevGitHubRepository[] }>("/github/repositories"),
  syncGitHubRepos: () =>
    apiJson<{ repositories: DevGitHubRepository[] }>(
      "/github/repositories/sync",
      { method: "POST" },
    ),
  linkGitHubRepo: (repoId: string, projectId: string | null) =>
    apiJson<{ repository: DevGitHubRepository }>(
      `/github/repositories/${repoId}/link`,
      {
        method: "POST",
        body: JSON.stringify({ project_id: projectId }),
      },
    ),
  getGitHubRepoDetails: (owner: string, repoName: string) =>
    apiJson<{
      repository: Record<string, unknown>;
      branches: Array<{ name: string; protected?: boolean }>;
      commits: Array<Record<string, unknown>>;
      pull_requests: Array<Record<string, unknown>>;
      issues: Array<Record<string, unknown>>;
      workflow_runs: Array<Record<string, unknown>>;
    }>(`/github/repositories/${owner}/${repoName}/details`),

  // Automations
  listAutomations: (projectId?: string) =>
    apiJson<{ automations: DevAutomation[] }>(
      `/automations${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ""}`,
    ),
  createAutomation: (payload: Record<string, unknown>) =>
    apiJson<{ automation: DevAutomation }>("/automations", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateAutomation: (automationId: string, payload: Record<string, unknown>) =>
    apiJson<{ automation: DevAutomation }>(`/automations/${automationId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteAutomation: (automationId: string) =>
    apiJson<{ deleted: boolean }>(`/automations/${automationId}`, {
      method: "DELETE",
    }),
  runAutomationNow: (automationId: string) =>
    apiJson<{ execution: DevExecution }>(`/automations/${automationId}/run`, {
      method: "POST",
    }),

  // Workflows
  listWorkflows: (projectId?: string) =>
    apiJson<{ workflows: DevWorkflow[] }>(
      `/workflows${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ""}`,
    ),
  createWorkflow: (payload: {
    project_id?: string | null;
    name: string;
    description?: string;
    nodes_json: WorkflowNode[];
    edges_json: WorkflowEdge[];
  }) =>
    apiJson<{ workflow: DevWorkflow }>("/workflows", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateWorkflow: (
    workflowId: string,
    payload: {
      project_id?: string | null;
      name?: string;
      description?: string;
      nodes_json?: WorkflowNode[];
      edges_json?: WorkflowEdge[];
      enabled?: boolean;
    },
  ) =>
    apiJson<{ workflow: DevWorkflow }>(`/workflows/${workflowId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  duplicateWorkflow: (workflowId: string) =>
    apiJson<{ workflow: DevWorkflow }>(`/workflows/${workflowId}/duplicate`, {
      method: "POST",
    }),
  deleteWorkflow: (workflowId: string) =>
    apiJson<{ deleted: boolean }>(`/workflows/${workflowId}`, {
      method: "DELETE",
    }),
  validateWorkflow: (nodes: WorkflowNode[], edges: WorkflowEdge[]) =>
    apiJson<{ valid: boolean; errors: string[] }>("/workflows/validate", {
      method: "POST",
      body: JSON.stringify({ nodes_json: nodes, edges_json: edges }),
    }),
  runWorkflow: (workflowId: string, projectId?: string | null) =>
    apiJson<{ execution: DevExecution; steps: DevWorkflowStep[] }>(
      `/workflows/${workflowId}/run`,
      {
        method: "POST",
        body: JSON.stringify({ project_id: projectId ?? null }),
      },
    ),

  // Executions, Command Center, Approvals
  executeProjectCommand: (
    projectId: string,
    payload: {
      command: string;
      kind?: "command" | "test" | "build" | "lint" | "typecheck";
      timeout_seconds?: number;
    },
  ) =>
    apiJson<{
      execution: DevExecution;
      approval?: DevApprovalRequest;
      requires_approval?: boolean;
    }>(`/projects/${projectId}/execute`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  runCommandCenterBatch: (payload: {
    project_ids: string[];
    operation:
      | "git_status"
      | "git_fetch"
      | "test"
      | "build"
      | "lint"
      | "typecheck"
      | "health_check"
      | "command";
    command?: string;
    mode: "sequential" | "parallel";
    concurrency?: number;
  }) =>
    apiJson<{
      batch_id: string;
      operation: string;
      mode: string;
      summary: {
        total: number;
        succeeded: number;
        failed: number;
        awaiting_approval: number;
      };
      results: Array<{
        project_id: string;
        project_name?: string;
        status: string;
        error?: string;
        execution?: DevExecution;
        result?: Record<string, unknown>;
      }>;
    }>("/command-center/batch", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listExecutions: (params?: {
    project_id?: string;
    kind?: string;
    status?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.project_id) qs.set("project_id", params.project_id);
    if (params?.kind) qs.set("kind", params.kind);
    if (params?.status) qs.set("status", params.status);
    if (params?.search) qs.set("search", params.search);
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.offset) qs.set("offset", String(params.offset));
    const q = qs.toString();
    return apiJson<{
      executions: DevExecution[];
      total: number;
      limit: number;
      offset: number;
    }>(`/executions${q ? `?${q}` : ""}`);
  },
  getExecutionDetail: (executionId: string) =>
    apiJson<{ execution: DevExecution; steps: DevWorkflowStep[] }>(
      `/executions/${executionId}`,
    ),
  cancelExecution: (executionId: string) =>
    apiJson<{ execution: DevExecution }>(`/executions/${executionId}/cancel`, {
      method: "POST",
    }),
  listApprovals: (status = "pending") =>
    apiJson<{ approvals: DevApprovalRequest[] }>(
      `/approvals?status=${encodeURIComponent(status)}`,
    ),
  decideApproval: (approvalId: string, decision: "approved" | "rejected") =>
    apiJson<{ approval: DevApprovalRequest; execution?: DevExecution }>(
      `/approvals/${approvalId}/decide`,
      {
        method: "POST",
        body: JSON.stringify({ decision }),
      },
    ),

  // AI Developer Assistant
  aiAssist: (payload: {
    prompt: string;
    project_id?: string | null;
    model_name?: string | null;
    execute_if_safe?: boolean;
  }) =>
    apiJson<{
      reply: string;
      project_id: string | null;
      model: string | null;
      llm_error: string | null;
      proposed_command: string | null;
      execution: DevExecution | null;
      context_summary: Record<string, unknown>;
    }>("/ai/assist", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Notifications & Audit
  listNotifications: (unreadOnly = false, limit = 50) =>
    apiJson<{ notifications: DevNotification[]; unread_count: number }>(
      `/notifications?unread_only=${String(unreadOnly)}&limit=${limit}`,
    ),
  markNotificationsRead: (notificationIds?: string[]) =>
    apiJson<{ updated: number }>("/notifications/read", {
      method: "POST",
      body: JSON.stringify({ notification_ids: notificationIds ?? null }),
    }),
  clearNotifications: () =>
    apiJson<{ deleted: number }>("/notifications", { method: "DELETE" }),
  listAuditLogs: (limit = 50, offset = 0) =>
    apiJson<{ audit_logs: DevAuditLog[] }>(
      `/audit-logs?limit=${limit}&offset=${offset}`,
    ),
};
