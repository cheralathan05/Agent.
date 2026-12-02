"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileCode2,
  FolderTree,
  GitBranch,
  Globe,
  KeyRound,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Square,
  Tablet,
  Terminal,
  Wrench,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { appBuilderApi } from "@/core/app-builder/api";
import type {
  BuilderBuild,
  BuilderFile,
  BuilderIntegration,
  BuilderProject,
  BuilderTask,
  BuilderTestReport,
  BuilderVersion,
  ZipExportScope,
} from "@/core/app-builder/types";
import { cn } from "@/lib/utils";

export function BuilderStatusPill({ status }: { status: string }) {
  const norm = status.toLowerCase();
  let cls = "border-white/10 bg-white/[0.04] text-zinc-400";
  let dot = "bg-zinc-500";
  if (
    [
      "preview_ready",
      "succeeded",
      "completed",
      "validated",
      "running",
      "ok",
      "fixed",
    ].includes(norm)
  ) {
    cls =
      norm === "running"
        ? "border-sky-500/30 bg-sky-500/10 text-sky-400"
        : "border-emerald-500/25 bg-emerald-500/10 text-emerald-400";
    dot = norm === "running" ? "bg-sky-400" : "bg-emerald-400";
  } else if (
    ["clarifying", "review", "needed", "pending", "planning"].includes(norm)
  ) {
    cls = "border-amber-500/25 bg-amber-500/10 text-amber-300";
    dot = "bg-amber-400";
  } else if (["failed", "invalid", "blocked", "error"].includes(norm)) {
    cls = "border-red-500/25 bg-red-500/10 text-red-400";
    dot = "bg-red-400";
  }
  return (
    <Badge
      variant="outline"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-mono text-[10px] uppercase",
        cls,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", dot)} />
      {status.replace(/_/g, " ")}
    </Badge>
  );
}

/* ── Architecture Visualizer Panel ─────────────────────────────────────────── */

export function ArchitecturePanel({ project }: { project: BuilderProject }) {
  const arch = project.architecture_json ?? {};
  const tables = arch.database_schema ?? [];
  const endpoints = arch.api_endpoints ?? [];
  const folders = arch.folder_structure ?? [];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-white">
          <Layers className="h-4 w-4 text-zinc-400" />
          System Architecture Flow
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          {[
            {
              title: "Client Layer",
              detail:
                project.tech_stack_json?.frontend_framework ??
                "Next.js + React",
              sub: `${(arch.frontend_components ?? []).length} UI modules`,
            },
            {
              title: "API & Business Logic",
              detail: project.tech_stack_json?.backend_framework ?? "FastAPI",
              sub: `${endpoints.length} typed routes`,
            },
            {
              title: "Auth & RBAC Gate",
              detail: "PBKDF2-SHA256 + HMAC",
              sub: (
                project.tech_stack_json?.authentication ?? ["Email/Password"]
              ).join(", "),
            },
            {
              title: "Persistence Layer",
              detail: project.tech_stack_json?.database ?? "SQLite",
              sub: `${tables.length} normalized tables`,
            },
          ].map((node) => (
            <div
              key={node.title}
              className="rounded-lg border border-white/[0.07] bg-[#090a0c] p-3 text-xs"
            >
              <div className="text-[10px] tracking-wider text-zinc-500 uppercase">
                {node.title}
              </div>
              <div className="mt-1 font-medium text-white">{node.detail}</div>
              <div className="mt-1 text-[11px] text-zinc-400">{node.sub}</div>
            </div>
          ))}
        </div>
        {arch.mermaid_diagram && (
          <pre className="mt-3 overflow-x-auto rounded-lg border border-white/[0.06] bg-[#08090a] p-3 font-mono text-[11px] text-zinc-400">
            {arch.mermaid_diagram}
          </pre>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-white">
            <Database className="h-4 w-4 text-zinc-400" />
            Database Schema ({tables.length} tables)
          </div>
          <div className="space-y-3">
            {tables.map((t) => (
              <div
                key={t.table}
                className="rounded-lg border border-white/[0.06] bg-[#090a0c] p-3 text-xs"
              >
                <div className="font-mono font-semibold text-white">
                  {t.table}
                </div>
                <div className="mt-2 space-y-1 font-mono text-[11px] text-zinc-400">
                  {t.columns.map((c) => (
                    <div key={c.name} className="flex justify-between">
                      <span className="text-zinc-200">{c.name}</span>
                      <span>{c.type}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-white">
            <FolderTree className="h-4 w-4 text-zinc-400" />
            Folder Structure & Endpoints
          </div>
          <div className="mb-3 max-h-40 overflow-y-auto rounded-lg border border-white/[0.06] bg-[#090a0c] p-3 font-mono text-[11px] text-zinc-300">
            {folders.map((p) => (
              <div key={p}>{p}</div>
            ))}
          </div>
          <div className="max-h-64 space-y-1.5 overflow-y-auto text-xs">
            {endpoints.map((ep, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-2 rounded border border-white/[0.06] bg-[#090a0c] px-2.5 py-1.5"
              >
                <div className="flex items-center gap-2 font-mono text-[11px]">
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-white">
                    {ep.method}
                  </span>
                  <span className="text-zinc-200">{ep.path}</span>
                </div>
                <span className="truncate text-[11px] text-zinc-500">
                  {ep.purpose}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Generated Source Files Explorer & Editor ──────────────────────────────── */

export function FilesPanel({
  projectId,
  files,
  onFilesUpdated,
}: {
  projectId: string;
  files: BuilderFile[];
  onFilesUpdated: () => Promise<void>;
}) {
  const [selectedPath, setSelectedPath] = useState<string>(
    files[0]?.path ?? "",
  );
  const activeFile =
    files.find((f) => f.path === selectedPath) ?? files[0] ?? null;
  const [draft, setDraft] = useState(activeFile?.content ?? "");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (activeFile) {
      setDraft(activeFile.content);
      setSelectedPath(activeFile.path);
    }
  }, [activeFile?.path, activeFile?.content]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async () => {
    if (!activeFile) return;
    setSaving(true);
    try {
      await appBuilderApi.saveFile(projectId, activeFile.path, draft);
      await onFilesUpdated();
    } finally {
      setSaving(false);
    }
  };

  if (files.length === 0) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#101114] px-6 py-16 text-center text-xs text-zinc-400">
        No source files generated yet. Confirm your specification and start the
        build to inspect real frontend, backend, database, and test files.
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-3 lg:col-span-4">
        <div className="mb-2 px-1 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
          Project Files ({files.length})
        </div>
        <div className="max-h-[60vh] space-y-1 overflow-y-auto">
          {files.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setSelectedPath(f.path);
                setDraft(f.content);
              }}
              className={cn(
                "flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left font-mono text-[11px] transition-colors",
                activeFile?.path === f.path
                  ? "bg-white text-black"
                  : "text-zinc-300 hover:bg-white/[0.06]",
              )}
            >
              <span className="truncate">{f.path}</span>
              <span className="ml-2 shrink-0 text-[10px] opacity-60">
                {f.file_type}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col rounded-xl border border-white/[0.08] bg-[#101114] lg:col-span-8">
        {activeFile && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2.5">
              <div className="flex items-center gap-2 font-mono text-xs text-white">
                <FileCode2 className="h-4 w-4 text-zinc-400" />
                {activeFile.path}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await navigator.clipboard.writeText(draft);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1400);
                  }}
                  className="h-7 border-white/12 bg-[#08090a] text-xs"
                >
                  <Copy className="mr-1 h-3 w-3" />
                  {copied ? "Copied" : "Copy"}
                </Button>
                <Button
                  size="sm"
                  disabled={saving || draft === activeFile.content}
                  onClick={() => void handleSave()}
                  className="h-7 bg-white text-xs text-black hover:bg-zinc-200"
                >
                  <Save className="mr-1 h-3 w-3" />
                  {saving ? "Saving..." : "Save File"}
                </Button>
              </div>
            </div>
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck={false}
              className="min-h-[55vh] flex-1 resize-none rounded-none border-0 bg-[#08090a] p-4 font-mono text-xs leading-relaxed text-zinc-200 focus-visible:ring-0"
            />
          </>
        )}
      </div>
    </div>
  );
}

/* ── Build Stages, Tasks & Recovery Panel ──────────────────────────────────── */

export function BuildTasksPanel({
  builds,
  tasks,
  onRecoverBuild,
  onStartBuild,
}: {
  builds: BuilderBuild[];
  tasks: BuilderTask[];
  onRecoverBuild: () => Promise<void>;
  onStartBuild: () => Promise<void>;
}) {
  const latest = builds[0] ?? null;
  const stages = latest?.stages_json ?? [];
  const completedTasks = tasks.filter((t) => t.status === "completed").length;
  const remainingTasks = Math.max(0, tasks.length - completedTasks);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <span>Live Build Pipeline</span>
              {latest && <BuilderStatusPill status={latest.status} />}
            </div>
            <div className="mt-1 flex flex-wrap gap-4 text-[11px] text-zinc-400">
              <span>
                Completed Tasks:{" "}
                <strong className="text-white">{completedTasks}</strong>
              </span>
              <span>
                Remaining:{" "}
                <strong className="text-white">{remainingTasks}</strong>
              </span>
              {latest && (
                <span>
                  Estimated Scope:{" "}
                  <strong className="text-white">
                    ~{latest.estimated_seconds}s
                  </strong>
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {latest?.status === "failed" && (
              <Button
                size="sm"
                onClick={() => void onRecoverBuild()}
                className="h-8 bg-amber-400 text-xs text-black hover:bg-amber-300"
              >
                <Wrench className="mr-1.5 h-3.5 w-3.5" />
                Recover Build
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => void onStartBuild()}
              className="h-8 border-white/12 bg-white/[0.04] text-xs"
            >
              <Play className="mr-1.5 h-3.5 w-3.5" />
              {latest ? "Run New Build" : "Start Build"}
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
          <div className="mb-3 text-xs font-semibold text-white">
            10 Build Stages & Dependency Tasks
          </div>
          <div className="space-y-2">
            {(stages.length > 0 ? stages : tasks).map((entry, idx) => {
              const st = entry.status;
              const title = "label" in entry ? entry.label : entry.title;
              const detail =
                "detail" in entry ? entry.detail : entry.output_summary;
              return (
                <div
                  key={idx}
                  className="flex items-start justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#090a0c] px-3 py-2 text-xs"
                >
                  <div className="flex items-start gap-2">
                    <div className="mt-0.5">
                      {st === "completed" ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      ) : st === "running" ? (
                        <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
                      ) : st === "failed" ? (
                        <XCircle className="h-4 w-4 text-red-400" />
                      ) : (
                        <Clock className="h-4 w-4 text-zinc-600" />
                      )}
                    </div>
                    <div>
                      <div className="font-medium text-zinc-100">
                        {idx + 1}. {title}
                      </div>
                      {detail && (
                        <div className="text-[11px] text-zinc-500">
                          {detail}
                        </div>
                      )}
                    </div>
                  </div>
                  <BuilderStatusPill status={st} />
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-white">
            <Terminal className="h-4 w-4 text-zinc-400" />
            Real-Time Build Logs
          </div>
          <pre className="max-h-[55vh] overflow-auto rounded-lg border border-white/[0.06] bg-[#08090a] p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-zinc-300">
            {latest?.logs_text && latest.logs_text.length > 0
              ? latest.logs_text
              : "Build logs will stream here when execution starts."}
          </pre>
        </div>
      </div>
    </div>
  );
}

/* ── Automated Testing & Security Analyzer Panel ───────────────────────────── */

export function TestingSecurityPanel({
  reports,
}: {
  reports: BuilderTestReport[];
}) {
  const latest = reports[0] ?? null;
  if (!latest) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#101114] px-6 py-16 text-center text-xs text-zinc-400">
        No test report recorded yet. Run a build to execute compilation, API,
        persistence, and static security scans.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
          <div className="text-[11px] text-zinc-500 uppercase">
            Checks Passed
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-emerald-400">
            {latest.passed_count}
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
          <div className="text-[11px] text-zinc-500 uppercase">Failed</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-red-400">
            {latest.failed_count}
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
          <div className="text-[11px] text-zinc-500 uppercase">
            Compile / Type
          </div>
          <div className="mt-2">
            <BuilderStatusPill
              status={latest.typecheck_passed ? "succeeded" : "failed"}
            />
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
          <div className="text-[11px] text-zinc-500 uppercase">
            Security Posture
          </div>
          <div className="mt-2">
            <BuilderStatusPill
              status={latest.lint_passed ? "validated" : "failed"}
            />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
        <div className="mb-3 text-xs font-semibold text-white">
          Automated Verification Checks (v{latest.version})
        </div>
        <div className="space-y-2">
          {latest.checks_json.map((c, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-white/[0.06] bg-[#090a0c] p-3 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-medium text-white">{c.name}</span>
                <BuilderStatusPill status={c.passed ? "succeeded" : "failed"} />
              </div>
              {c.output && (
                <pre className="mt-2 font-mono text-[11px] whitespace-pre-wrap text-zinc-400">
                  {c.output}
                </pre>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-white">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          Static Security Analyzer ({latest.security_findings_json.length})
        </div>
        <div className="space-y-2">
          {latest.security_findings_json.map((f, idx) => (
            <div
              key={idx}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#090a0c] px-3 py-2 text-xs"
            >
              <div>
                <span className="font-mono text-[11px] text-zinc-400">
                  {f.file}:{" "}
                </span>
                <span className="text-zinc-200">{f.issue}</span>
              </div>
              <BuilderStatusPill
                status={
                  f.severity === "high"
                    ? "failed"
                    : f.severity === "medium"
                      ? "warning"
                      : "validated"
                }
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Live Isolated Preview, Health Monitor & Scoped ZIP Completion ─────────── */

export function PreviewAndDownloadPanel({
  project,
  versions,
  previewLogs,
  onRefreshBundle,
}: {
  project: BuilderProject;
  versions: BuilderVersion[];
  previewLogs: string[];
  onRefreshBundle: () => Promise<void>;
}) {
  const [viewport, setViewport] = useState<"desktop" | "tablet" | "mobile">(
    "desktop",
  );
  const [fullscreen, setFullscreen] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState<ZipExportScope | null>(null);
  const [healthInfo, setHealthInfo] = useState<Record<string, unknown> | null>(
    null,
  );
  const [liveLogs, setLiveLogs] = useState<string[]>(previewLogs);
  const [showLogs, setShowLogs] = useState(false);

  const checkHealth = async () => {
    try {
      const h = await appBuilderApi.previewHealth(project.id);
      setHealthInfo(h.health ?? null);
      setLiveLogs(h.logs ?? []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    setLiveLogs(previewLogs);
  }, [previewLogs]);

  const handleTogglePreview = async (action: "start" | "stop") => {
    setBusy(true);
    try {
      if (action === "start") await appBuilderApi.startPreview(project.id);
      else await appBuilderApi.stopPreview(project.id);
      await onRefreshBundle();
      await checkHealth();
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async (scope: ZipExportScope) => {
    setDownloading(scope);
    try {
      await appBuilderApi.downloadZip(project.id, scope, project.slug);
    } finally {
      setDownloading(null);
    }
  };

  const isRunning =
    project.preview_status === "running" && Boolean(project.preview_url);
  const widthCls =
    viewport === "desktop"
      ? "w-full"
      : viewport === "tablet"
        ? "mx-auto w-[768px] max-w-full"
        : "mx-auto w-[390px] max-w-full";

  return (
    <div className="space-y-4">
      {/* Completion & Verified ZIP Download Bar */}
      <div className="rounded-xl border border-white/[0.1] bg-[#101114] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <span>{project.name}</span>
              <Badge
                variant="outline"
                className="border-white/15 font-mono text-[10px]"
              >
                v{project.active_version}
              </Badge>
              <BuilderStatusPill status={project.preview_status} />
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Complete generated repository verified cleanly (secrets excluded;{" "}
              <code className="font-mono text-zinc-300">.env.example</code>{" "}
              included).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={downloading !== null}
              onClick={() => void handleDownload("full")}
              className="h-9 bg-white px-4 text-xs font-semibold text-black hover:bg-zinc-200"
            >
              {downloading === "full" ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="mr-1.5 h-3.5 w-3.5" />
              )}
              DOWNLOAD COMPLETE PROJECT (.ZIP)
            </Button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3 text-xs">
          <span className="text-zinc-500">Scoped Downloads:</span>
          {(
            [
              ["frontend", "Frontend"],
              ["backend", "Backend"],
              ["database", "Database Schema"],
              ["docs", "Documentation"],
            ] as Array<[ZipExportScope, string]>
          ).map(([sc, lbl]) => (
            <Button
              key={sc}
              size="sm"
              variant="outline"
              disabled={downloading !== null}
              onClick={() => void handleDownload(sc)}
              className="h-7 border-white/12 bg-[#08090a] text-[11px]"
            >
              {downloading === sc && (
                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              )}
              {lbl}
            </Button>
          ))}
        </div>
      </div>

      {/* Live Preview Controls & Viewport */}
      <div
        className={cn(
          "overflow-hidden rounded-xl border border-white/[0.08] bg-[#101114]",
          fullscreen && "fixed inset-4 z-50 flex flex-col",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-3 py-2.5">
          <div className="flex items-center gap-1.5">
            {(
              [
                ["desktop", Monitor],
                ["tablet", Tablet],
                ["mobile", Smartphone],
              ] as const
            ).map(([mode, Icon]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewport(mode)}
                className={cn(
                  "inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] capitalize",
                  viewport === mode
                    ? "bg-white text-black"
                    : "text-zinc-400 hover:text-white",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {mode}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void checkHealth()}
              className="h-7 border-white/10 bg-[#08090a] text-[11px]"
            >
              Health Check
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowLogs((v) => !v)}
              className="h-7 border-white/10 bg-[#08090a] text-[11px]"
            >
              <Terminal className="mr-1 h-3 w-3" />
              Console Logs
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIframeKey((k) => k + 1)}
              className="h-7 border-white/10 bg-[#08090a] text-[11px]"
            >
              <RefreshCw className="mr-1 h-3 w-3" />
              Refresh
            </Button>
            {isRunning && (
              <Button
                size="sm"
                variant="outline"
                asChild
                className="h-7 border-white/10 bg-[#08090a] text-[11px]"
              >
                <a href={project.preview_url} target="_blank" rel="noreferrer">
                  <ExternalLink className="mr-1 h-3 w-3" />
                  New Tab
                </a>
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => setFullscreen((v) => !v)}
              className="h-7 border-white/10 bg-[#08090a] text-[11px]"
            >
              {fullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </Button>
            {isRunning ? (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void handleTogglePreview("stop")}
                className="h-7 border-red-500/30 bg-red-500/10 text-[11px] text-red-300"
              >
                <Square className="mr-1 h-3 w-3" />
                Stop
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={busy}
                onClick={() => void handleTogglePreview("start")}
                className="h-7 bg-white text-[11px] text-black hover:bg-zinc-200"
              >
                <Play className="mr-1 h-3 w-3" />
                {busy ? "Starting..." : "Start Preview"}
              </Button>
            )}
          </div>
        </div>

        {showLogs && (
          <div className="border-b border-white/[0.08] bg-[#07080a] p-3">
            {healthInfo && (
              <div className="mb-2 font-mono text-[11px] text-emerald-400">
                Health Monitor: {JSON.stringify(healthInfo)}
              </div>
            )}
            <pre className="max-h-36 overflow-auto font-mono text-[11px] text-zinc-400">
              {liveLogs.length > 0
                ? liveLogs.join("\n")
                : "No runtime logs captured yet."}
            </pre>
          </div>
        )}

        <div className="flex-1 bg-[#060708] p-3">
          {isRunning ? (
            <div
              className={cn(
                "overflow-hidden rounded-lg border border-white/10 bg-black transition-all",
                widthCls,
              )}
            >
              <iframe
                key={`${project.preview_url}-${iframeKey}`}
                src={project.preview_url}
                title={`Live Preview - ${project.name}`}
                className={cn(
                  "w-full border-0",
                  fullscreen ? "h-[78vh]" : "h-[600px]",
                )}
              />
            </div>
          ) : (
            <div className="flex h-72 flex-col items-center justify-center text-xs text-zinc-400">
              <Globe className="mb-2 h-6 w-6 text-zinc-600" />
              <p>Preview runtime is stopped or waiting for build completion.</p>
              <Button
                size="sm"
                disabled={busy}
                onClick={() => void handleTogglePreview("start")}
                className="mt-3 h-8 bg-white text-xs text-black hover:bg-zinc-200"
              >
                Launch Isolated Preview Server
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Version History */}
      {versions.length > 0 && (
        <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-white">
            <GitBranch className="h-4 w-4 text-zinc-400" />
            Version History ({versions.length})
          </div>
          <div className="space-y-2 text-xs">
            {versions.map((v) => (
              <div
                key={v.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#090a0c] px-3 py-2"
              >
                <div>
                  <span className="font-mono font-semibold text-white">
                    v{v.version_number}
                  </span>{" "}
                  <span className="text-zinc-200">{v.summary}</span>
                </div>
                <span className="text-[11px] text-zinc-500">
                  {new Date(v.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ── External API Integrations Manager ─────────────────────────────────────── */

export function IntegrationsPanel({
  projectId,
  integrations,
  onUpdated,
}: {
  projectId: string;
  integrations: BuilderIntegration[];
  onUpdated: () => Promise<void>;
}) {
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSave = async (provider: string, skip = false) => {
    setBusyProvider(provider);
    setFeedback(null);
    try {
      const res = await appBuilderApi.configureIntegration(projectId, {
        provider,
        api_key: skip ? undefined : (keys[provider] ?? ""),
        skip,
      });
      setKeys((prev) => ({ ...prev, [provider]: "" }));
      setFeedback(
        res.integration.error_message
          ? `${res.integration.display_name}: ${res.integration.error_message}`
          : `${res.integration.display_name} marked ${res.integration.status}.`,
      );
      await onUpdated();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to configure integration",
      );
    } finally {
      setBusyProvider(null);
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.05] px-4 py-2.5 text-xs text-zinc-200">
          <AlertTriangle className="h-4 w-4 text-amber-400" />
          <span>{feedback}</span>
        </div>
      )}

      {integrations.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#101114] px-6 py-12 text-center text-xs text-zinc-400">
          No external third-party APIs are required for this application.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {integrations.map((integ) => (
            <div
              key={integ.id}
              className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#101114] p-4 text-xs"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <KeyRound className="h-4 w-4 text-zinc-400" />
                    {integ.display_name}
                    {integ.required && (
                      <Badge
                        variant="outline"
                        className="border-amber-500/30 text-[10px] text-amber-300"
                      >
                        Required
                      </Badge>
                    )}
                  </div>
                  <BuilderStatusPill status={integ.status} />
                </div>

                <p className="mt-2 leading-relaxed text-zinc-400">
                  {integ.reason}
                </p>

                <div className="mt-2 flex flex-wrap gap-3 text-[11px]">
                  <a
                    href={integ.key_portal_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-zinc-200 underline"
                  >
                    Get Key <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={integ.docs_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-zinc-400 underline hover:text-white"
                  >
                    Official Docs <ExternalLink className="h-3 w-3" />
                  </a>
                  <span className="font-mono text-zinc-500">
                    {integ.env_var_name}
                  </span>
                </div>

                {integ.masked_key && (
                  <div className="mt-2 font-mono text-[11px] text-emerald-400">
                    Saved Key: {integ.masked_key}
                  </div>
                )}
                {integ.error_message && (
                  <div className="mt-1 text-[11px] text-red-400">
                    {integ.error_message}
                  </div>
                )}
              </div>

              <div className="mt-4 flex gap-2 border-t border-white/[0.06] pt-3">
                <Input
                  type="password"
                  value={keys[integ.provider] ?? ""}
                  onChange={(e) =>
                    setKeys((prev) => ({
                      ...prev,
                      [integ.provider]: e.target.value,
                    }))
                  }
                  placeholder={`Enter ${integ.env_var_name}...`}
                  className="h-8 border-white/10 bg-[#08090a] text-xs"
                />
                <Button
                  size="sm"
                  disabled={busyProvider === integ.provider}
                  onClick={() => void handleSave(integ.provider, false)}
                  className="h-8 shrink-0 bg-white text-xs text-black hover:bg-zinc-200"
                >
                  {busyProvider === integ.provider ? "Checking..." : "Verify"}
                </Button>
                {!integ.required && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyProvider === integ.provider}
                    onClick={() => void handleSave(integ.provider, true)}
                    className="h-8 shrink-0 border-white/12 bg-[#08090a] text-xs"
                  >
                    Skip
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
