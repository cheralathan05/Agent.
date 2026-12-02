import { fetch } from "@/core/api/fetcher";

import type {
  CollectChatResponse,
  CollectCollection,
  CollectEvent,
  CollectExport,
  CollectHealthSummary,
  CollectJob,
  CollectPlan,
  CollectPlanField,
  CollectRecord,
  CollectRecordsPage,
  CollectReport,
  CollectSource,
  CollectWorkspaceBundle,
  ExportFormat,
} from "./types";

const BASE = "/api/collect";

async function parseError(res: Response): Promise<string> {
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
    // Ignore JSON parse failures
  }
  return message;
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

export interface RecordQueryParams {
  q?: string;
  verification?: string;
  location?: string;
  has_field?: string;
  sort_by?: string;
  sort_dir?: string;
  page?: number;
  page_size?: number;
}

export const collectApi = {
  health: () => apiJson<CollectHealthSummary>("/health"),

  listCollections: (limit = 50) =>
    apiJson<{ items: CollectCollection[] }>(`/collections?limit=${limit}`),

  createCollection: (payload: {
    title?: string;
    objective?: string;
    model_name?: string;
    config_json?: Record<string, unknown>;
  }) =>
    apiJson<CollectWorkspaceBundle>("/collections", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getWorkspace: (collectionId: string) =>
    apiJson<CollectWorkspaceBundle>(`/collections/${collectionId}`),

  updateCollection: (
    collectionId: string,
    payload: {
      title?: string;
      objective?: string;
      model_name?: string;
      config_json?: Record<string, unknown>;
    },
  ) =>
    apiJson<{ collection: CollectCollection }>(`/collections/${collectionId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteCollection: (collectionId: string) =>
    apiJson<{ deleted: boolean }>(`/collections/${collectionId}`, {
      method: "DELETE",
    }),

  chatTurn: (
    collectionId: string,
    payload: { message: string; urls?: string[]; model_name?: string },
  ) =>
    apiJson<CollectChatResponse>(`/collections/${collectionId}/chat`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  attachUrls: (collectionId: string, urls: string[]) =>
    apiJson<{ sources: CollectSource[] }>(
      `/collections/${collectionId}/attachments/urls`,
      {
        method: "POST",
        body: JSON.stringify({ urls }),
      },
    ),

  attachFile: async (collectionId: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(
      `${BASE}/collections/${collectionId}/attachments/files`,
      {
        method: "POST",
        body: form,
      },
    );
    if (!res.ok) {
      throw new Error(await parseError(res));
    }
    return (await res.json()) as { source: CollectSource };
  },

  updatePlan: (
    collectionId: string,
    payload: {
      objective?: string;
      target_count?: number;
      scope_json?: Record<string, unknown>;
      fields_json?: CollectPlanField[];
      source_strategy_json?: Record<string, unknown>;
      verification_strategy?: string;
      output_format?: string;
      estimated_scope?: string;
    },
  ) =>
    apiJson<{ plan: CollectPlan }>(`/collections/${collectionId}/plan`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  approvePlan: (collectionId: string, start = true) =>
    apiJson<{ plan: CollectPlan; job: CollectJob | null }>(
      `/collections/${collectionId}/plan/approve?start=${start ? "true" : "false"}`,
      { method: "POST" },
    ),

  startJob: (collectionId: string) =>
    apiJson<{ job: CollectJob }>(`/collections/${collectionId}/jobs/start`, {
      method: "POST",
    }),

  pauseJob: (jobId: string) =>
    apiJson<{ job: CollectJob }>(`/jobs/${jobId}/pause`, { method: "POST" }),

  resumeJob: (jobId: string) =>
    apiJson<{ job: CollectJob }>(`/jobs/${jobId}/resume`, { method: "POST" }),

  cancelJob: (jobId: string) =>
    apiJson<{ job: CollectJob }>(`/jobs/${jobId}/cancel`, { method: "POST" }),

  retryFailedSources: (jobId: string) =>
    apiJson<{ job: CollectJob; retried_sources: number }>(
      `/jobs/${jobId}/retry-failed`,
      { method: "POST" },
    ),

  sendLiveInstruction: (
    jobId: string,
    instruction: string,
    confirmed = false,
  ) =>
    apiJson<{
      classification: string;
      confirm_required?: boolean;
      consequence?: string;
      reply: string;
    }>(`/jobs/${jobId}/live-instruction`, {
      method: "POST",
      body: JSON.stringify({ instruction, confirmed }),
    }),

  listSources: (collectionId: string, status?: string) => {
    const q = status ? `?status=${encodeURIComponent(status)}` : "";
    return apiJson<{ items: CollectSource[] }>(
      `/collections/${collectionId}/sources${q}`,
    );
  },

  listRecords: (collectionId: string, params: RecordQueryParams = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.verification) qs.set("verification", params.verification);
    if (params.location) qs.set("location", params.location);
    if (params.has_field) qs.set("has_field", params.has_field);
    if (params.sort_by) qs.set("sort_by", params.sort_by);
    if (params.sort_dir) qs.set("sort_dir", params.sort_dir);
    if (params.page) qs.set("page", String(params.page));
    if (params.page_size) qs.set("page_size", String(params.page_size));
    const qStr = qs.toString();
    return apiJson<CollectRecordsPage>(
      `/collections/${collectionId}/records${qStr ? `?${qStr}` : ""}`,
    );
  },

  getRecordDetail: (recordId: string) =>
    apiJson<{ record: CollectRecord }>(`/records/${recordId}`),

  updateRecordNotes: (recordId: string, notes: string) =>
    apiJson<{ record: CollectRecord }>(`/records/${recordId}`, {
      method: "PATCH",
      body: JSON.stringify({ notes }),
    }),

  generateReport: (
    collectionId: string,
    payload: {
      title?: string;
      summary_length?: "short" | "standard" | "detailed";
      include_comparison?: boolean;
      include_sources?: boolean;
      include_limitations?: boolean;
      top_findings_limit?: number;
    } = {},
  ) =>
    apiJson<{ report: CollectReport }>(`/collections/${collectionId}/reports`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  refineReport: (reportId: string, instruction: string) =>
    apiJson<{ report: CollectReport }>(`/reports/${reportId}/refine`, {
      method: "POST",
      body: JSON.stringify({ instruction }),
    }),

  createExport: (
    collectionId: string,
    payload: {
      format: ExportFormat;
      report_id?: string | null;
      record_ids?: string[] | null;
      filters?: Record<string, unknown>;
    },
  ) =>
    apiJson<{ export: CollectExport; download_url: string }>(
      `/collections/${collectionId}/exports`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),

  downloadExportFile: async (downloadUrl: string, fallbackName: string) => {
    const res = await fetch(downloadUrl, { method: "GET" });
    if (!res.ok) {
      throw new Error(await parseError(res));
    }
    const blob = await res.blob();
    const disposition = res.headers.get("Content-Disposition") ?? "";
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    const filename = match?.[1] ?? fallbackName;
    const objectUrl = URL.createObjectURL(blob);
    try {
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  },

  subscribeEvents: (
    collectionId: string,
    onEvent: (eventType: string, ev: CollectEvent | null) => void,
    onError?: () => void,
  ): (() => void) => {
    const source = new EventSource(
      `${BASE}/collections/${collectionId}/events/stream`,
      { withCredentials: true },
    );
    const eventNames = [
      "connected",
      "stage_update",
      "source_processed",
      "live_instruction_applied",
      "job_completed",
      "job_failed",
      "job_paused",
      "job_resumed",
      "job_cancelled",
      "search_warning",
    ];
    for (const name of eventNames) {
      source.addEventListener(name, (raw) => {
        try {
          const msg = raw as MessageEvent<string>;
          const parsed = JSON.parse(msg.data) as CollectEvent;
          onEvent(name, parsed);
        } catch {
          onEvent(name, null);
        }
      });
    }
    source.onerror = () => {
      onError?.();
    };
    return () => {
      source.close();
    };
  },
};
