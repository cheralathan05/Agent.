"use client";

import { CheckSquare, Layers, Play, Square } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import {
  AutomationShell,
  EmptyStateCard,
  LiveTerminalPanel,
  StatusBadge,
} from "@/components/automation/automation-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { devAutomationApi } from "@/core/dev-automation/api";
import { useDevAutomation } from "@/core/dev-automation/context";

type BatchOperation =
  | "git_status"
  | "git_fetch"
  | "test"
  | "build"
  | "lint"
  | "typecheck"
  | "health_check"
  | "command";

export default function CommandCenterPage() {
  const { projects, refreshAll } = useDevAutomation();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [operation, setOperation] = useState<BatchOperation>("git_status");
  const [customCommand, setCustomCommand] = useState("");
  const [mode, setMode] = useState<"sequential" | "parallel">("parallel");
  const [concurrency, setConcurrency] = useState(3);
  const [running, setRunning] = useState(false);
  const [batchResult, setBatchResult] = useState<{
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
      execution?: {
        output?: string;
        command?: string;
        duration_ms?: number | null;
      };
      result?: Record<string, unknown>;
    }>;
  } | null>(null);

  const toggleProject = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const selectAll = () => {
    setSelectedIds(projects.map((p) => p.id));
  };

  const clearSelection = () => {
    setSelectedIds([]);
  };

  const handleRunBatch = async () => {
    if (selectedIds.length === 0) {
      toast.error("Select at least one local project.");
      return;
    }
    if (operation === "command" && !customCommand.trim()) {
      toast.error("Enter a command to run across the selected projects.");
      return;
    }
    setRunning(true);
    try {
      const res = await devAutomationApi.runCommandCenterBatch({
        project_ids: selectedIds,
        operation,
        command: operation === "command" ? customCommand.trim() : undefined,
        mode,
        concurrency: mode === "parallel" ? concurrency : 1,
      });
      setBatchResult(res);
      toast.success(
        `Batch complete: ${res.summary.succeeded}/${res.summary.total} succeeded.`,
      );
      await refreshAll();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Batch execution failed",
      );
    } finally {
      setRunning(false);
    }
  };

  return (
    <AutomationShell
      title="Multi-Project Command Center"
      description="Run Git checks, tests, builds, linters, health checks, or allowlisted commands across multiple local repositories simultaneously."
      breadcrumb="Command Center"
      showProjectSelector={false}
    >
      {projects.length === 0 ? (
        <EmptyStateCard
          title="No local projects registered"
          description="Register two or more local repositories in Projects to orchestrate multi-project operations."
          action={
            <Button size="sm" asChild>
              <Link href="/workspace/automation/projects">
                Register Projects
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Target Projects Selection */}
          <div className="border-border bg-card space-y-3 rounded-lg border p-4 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold tracking-wider uppercase">
                Target Projects ({selectedIds.length}/{projects.length})
              </h2>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 text-[11px]"
                  onClick={selectAll}
                >
                  Select All
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 text-[11px]"
                  onClick={clearSelection}
                >
                  Clear
                </Button>
              </div>
            </div>

            <div className="max-h-96 space-y-1.5 overflow-y-auto">
              {projects.map((p) => {
                const checked = selectedIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleProject(p.id)}
                    className={`border-border flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                      checked
                        ? "border-foreground/50 bg-secondary/60"
                        : "hover:bg-secondary/30"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {checked ? (
                        <CheckSquare className="size-3.5 shrink-0" />
                      ) : (
                        <Square className="text-muted-foreground size-3.5 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          {p.display_name}
                        </div>
                        <div className="text-muted-foreground truncate font-mono text-[10px]">
                          {p.local_path}
                        </div>
                      </div>
                    </div>
                    {p.current_branch && (
                      <Badge
                        variant="outline"
                        className="shrink-0 font-mono text-[10px]"
                      >
                        {p.current_branch}
                      </Badge>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Batch Operation Controls */}
          <div className="border-border bg-card space-y-4 rounded-lg border p-4 lg:col-span-7">
            <h2 className="text-xs font-semibold tracking-wider uppercase">
              Batch Operation Configuration
            </h2>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="text-muted-foreground text-xs">
                  Operation
                </label>
                <Select
                  value={operation}
                  onValueChange={(v) => setOperation(v as BatchOperation)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="git_status">Git Status</SelectItem>
                    <SelectItem value="git_fetch">Git Fetch</SelectItem>
                    <SelectItem value="test">Run Detected Tests</SelectItem>
                    <SelectItem value="build">Run Detected Build</SelectItem>
                    <SelectItem value="lint">Run Lint</SelectItem>
                    <SelectItem value="typecheck">Run Typecheck</SelectItem>
                    <SelectItem value="health_check">Health Check</SelectItem>
                    <SelectItem value="command">Custom Command</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-muted-foreground text-xs">
                  Execution Mode
                </label>
                <Select
                  value={mode}
                  onValueChange={(v) => setMode(v as "sequential" | "parallel")}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="parallel">Parallel</SelectItem>
                    <SelectItem value="sequential">Sequential</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-muted-foreground text-xs">
                  Concurrency
                </label>
                <Input
                  type="number"
                  min={1}
                  max={8}
                  disabled={mode === "sequential"}
                  value={concurrency}
                  onChange={(e) =>
                    setConcurrency(
                      Math.max(1, Math.min(8, Number(e.target.value) || 1)),
                    )
                  }
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {operation === "command" && (
              <div className="space-y-1">
                <label className="text-muted-foreground text-xs">
                  Custom Command
                </label>
                <Input
                  placeholder="pytest -q"
                  value={customCommand}
                  onChange={(e) => setCustomCommand(e.target.value)}
                  className="font-mono text-xs"
                />
                <p className="text-muted-foreground text-[11px]">
                  Shell metacharacters (;|&amp;&amp;) are rejected; unapproved
                  executables trigger approval requests per project.
                </p>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <div className="text-muted-foreground flex items-center gap-2 text-xs">
                <Layers className="size-3.5" />
                <span>
                  {selectedIds.length} project(s) queued ({mode})
                </span>
              </div>
              <Button
                size="sm"
                disabled={running || selectedIds.length === 0}
                onClick={() => void handleRunBatch()}
              >
                <Play className="mr-1.5 size-3.5" />
                {running ? "Executing Batch…" : "Execute Batch"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Batch Results */}
      {batchResult && (
        <section className="space-y-3">
          <div className="border-border bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs">
            <div className="font-mono">
              Batch <strong>{batchResult.batch_id.slice(0, 8)}</strong> ·{" "}
              {batchResult.operation} ({batchResult.mode})
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">
                Total: {batchResult.summary.total}
              </Badge>
              <Badge
                variant="outline"
                className="border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
              >
                Succeeded: {batchResult.summary.succeeded}
              </Badge>
              <Badge
                variant="outline"
                className="border-red-500/30 bg-red-500/10 text-red-500"
              >
                Failed: {batchResult.summary.failed}
              </Badge>
              {batchResult.summary.awaiting_approval > 0 && (
                <Badge
                  variant="outline"
                  className="border-amber-500/30 bg-amber-500/10 text-amber-500"
                >
                  Awaiting Approval: {batchResult.summary.awaiting_approval}
                </Badge>
              )}
            </div>
          </div>

          <div className="space-y-3">
            {batchResult.results.map((item) => (
              <div
                key={item.project_id}
                className="border-border bg-card space-y-2 rounded-lg border p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    {item.project_name ?? item.project_id}
                  </span>
                  <StatusBadge status={item.status} />
                </div>
                {item.error && (
                  <p className="font-mono text-xs text-red-400">{item.error}</p>
                )}
                {item.execution?.output && (
                  <LiveTerminalPanel
                    title={item.project_name ?? "Output"}
                    command={item.execution.command}
                    output={item.execution.output}
                    status={item.status}
                  />
                )}
                {!item.execution?.output && item.result && (
                  <pre className="bg-background border-border max-h-48 overflow-auto rounded border p-2.5 font-mono text-[11px]">
                    {JSON.stringify(item.result, null, 2)}
                  </pre>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </AutomationShell>
  );
}
