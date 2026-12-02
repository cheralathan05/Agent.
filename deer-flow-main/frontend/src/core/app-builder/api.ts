import { fetch } from "@/core/api/fetcher";

import type {
  BuilderAttachment,
  BuilderBuild,
  BuilderHealthSummary,
  BuilderIntegration,
  BuilderProject,
  BuilderWorkspaceBundle,
  ZipExportScope,
} from "./types";

const BASE = "/api/app-builder";

async function parseError(res: Response): Promise<string> {
  let msg = `Request failed (${res.status})`;
  try {
    const data = await res.json();
    if (typeof data?.detail === "string") msg = data.detail;
    else if (typeof data?.detail?.message === "string")
      msg = data.detail.message;
    else if (typeof data?.message === "string") msg = data.message;
  } catch {
    // ignore parse failure
  }
  return msg;
}

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw new Error(await parseError(res));
  }
  return (await res.json()) as T;
}

export const appBuilderApi = {
  health: () => apiJson<BuilderHealthSummary>("/health"),

  listProjects: (limit = 50) =>
    apiJson<{ items: BuilderProject[] }>(`/projects?limit=${limit}`),

  createProject: (payload: {
    prompt: string;
    name?: string;
    build_mode?: "full_stack" | "rapid" | "enterprise";
    model_name?: string;
    attachments?: BuilderAttachment[];
  }) =>
    apiJson<BuilderWorkspaceBundle>("/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getWorkspace: (projectId: string) =>
    apiJson<BuilderWorkspaceBundle>(`/projects/${projectId}`),

  updateSpec: (
    projectId: string,
    payload: {
      name?: string;
      description?: string;
      category?: string;
      status?: string;
      requirements_json?: Record<string, unknown>;
      tech_stack_json?: Record<string, unknown>;
      design_system_json?: Record<string, unknown>;
    },
  ) =>
    apiJson<BuilderWorkspaceBundle>(`/projects/${projectId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteProject: (projectId: string) =>
    apiJson<{ deleted: boolean }>(`/projects/${projectId}`, {
      method: "DELETE",
    }),

  duplicateProject: (projectId: string) =>
    apiJson<BuilderWorkspaceBundle>(`/projects/${projectId}/duplicate`, {
      method: "POST",
    }),

  chatTurn: (
    projectId: string,
    payload: {
      message?: string;
      question_key?: string | null;
      selected_option?: string | null;
      decision_mode?:
        | "answer"
        | "decide"
        | "recommend"
        | "skip"
        | "unknown"
        | "change";
      answer_payload?: Record<string, unknown>;
    },
  ) =>
    apiJson<{
      bundle: BuilderWorkspaceBundle;
      action: Record<string, unknown>;
    }>(`/projects/${projectId}/chat`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  improveRequirements: (projectId: string) =>
    apiJson<{
      missing_features: string[];
      security_recommendations: string[];
      ux_recommendations: string[];
    }>(`/projects/${projectId}/improve-requirements`, { method: "POST" }),

  adviseStack: (projectId: string) =>
    apiJson<{
      recommended: Record<string, string>;
      current: Record<string, unknown>;
      reasoning: string;
    }>(`/projects/${projectId}/advise-stack`, { method: "POST" }),

  configureIntegration: (
    projectId: string,
    payload: { provider: string; api_key?: string; skip?: boolean },
  ) =>
    apiJson<{ integration: BuilderIntegration }>(
      `/projects/${projectId}/integrations`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),

  startBuild: (projectId: string) =>
    apiJson<{ build: BuilderBuild }>(`/projects/${projectId}/build`, {
      method: "POST",
    }),

  recoverBuild: (projectId: string) =>
    apiJson<{ build: BuilderBuild }>(`/projects/${projectId}/recover`, {
      method: "POST",
    }),

  modifyApp: (projectId: string, instruction: string) =>
    apiJson<{
      bundle: BuilderWorkspaceBundle;
      summary: string;
      version: number;
    }>(`/projects/${projectId}/modify`, {
      method: "POST",
      body: JSON.stringify({ instruction }),
    }),

  saveFile: (projectId: string, path: string, content: string) =>
    apiJson<BuilderWorkspaceBundle>(`/projects/${projectId}/files`, {
      method: "POST",
      body: JSON.stringify({ path, content }),
    }),

  startPreview: (projectId: string) =>
    apiJson<{ preview_url: string; port: number; status: string }>(
      `/projects/${projectId}/preview/start`,
      { method: "POST" },
    ),

  stopPreview: (projectId: string) =>
    apiJson<{ status: string }>(`/projects/${projectId}/preview/stop`, {
      method: "POST",
    }),

  previewHealth: (projectId: string) =>
    apiJson<{
      status: string;
      health?: Record<string, unknown>;
      logs: string[];
      error?: string;
    }>(`/projects/${projectId}/preview/health`),

  downloadZip: async (
    projectId: string,
    scope: ZipExportScope = "full",
    fallbackSlug = "generated-app",
  ) => {
    const res = await fetch(
      `${BASE}/projects/${projectId}/download?scope=${scope}`,
      {
        method: "GET",
      },
    );
    if (!res.ok) {
      throw new Error(await parseError(res));
    }
    const blob = await res.blob();
    const disp = res.headers.get("Content-Disposition") ?? "";
    const match = /filename="?([^";]+)"?/i.exec(disp);
    const filename = match?.[1] ?? `${fallbackSlug}-${scope}.zip`;
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      URL.revokeObjectURL(url);
    }
  },

  subscribeEvents: (
    projectId: string,
    onEvent: (eventType: string, data: Record<string, unknown> | null) => void,
  ): (() => void) => {
    const source = new EventSource(
      `${BASE}/projects/${projectId}/events/stream`,
      { withCredentials: true },
    );
    const events = [
      "connected",
      "stage_update",
      "log_line",
      "task_update",
      "preview_ready",
      "build_completed",
      "build_failed",
    ];
    for (const evName of events) {
      source.addEventListener(evName, (raw) => {
        try {
          const msg = raw as MessageEvent<string>;
          onEvent(evName, JSON.parse(msg.data) as Record<string, unknown>);
        } catch {
          onEvent(evName, null);
        }
      });
    }
    return () => {
      source.close();
    };
  },
};
