"use client";

import { Play, ShieldAlert, Square, Terminal } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  AutomationShell,
  EmptyStateCard,
  LiveTerminalPanel,
  StatusBadge,
} from "@/components/automation/automation-shell";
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
import type { DevExecution } from "@/core/dev-automation/types";

type RunKind = "command" | "test" | "build" | "lint" | "typecheck";

export default function TestBuildPage() {
  const { selectedProject, selectedProjectId, liveLogs, refreshAll } =
    useDevAutomation();

  const [kind, setKind] = useState<RunKind>("test");
  const [command, setCommand] = useState("");
  const [timeoutSec, setTimeoutSec] = useState(300);
  const [running, setRunning] = useState(false);
  const [activeExecution, setActiveExecution] = useState<DevExecution | null>(
    null,
  );
  const [history, setHistory] = useState<DevExecution[]>([]);

  const loadHistory = useCallback(async () => {
    if (!selectedProjectId) {
      setHistory([]);
      return;
    }
    try {
      const res = await devAutomationApi.listExecutions({
        project_id: selectedProjectId,
        limit: 20,
      });
      setHistory(
        res.executions.filter((e) =>
          ["test", "build", "lint", "typecheck", "command"].includes(e.kind),
        ),
      );
    } catch {
      // Ignore silent refresh error
    }
  }, [selectedProjectId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const execute = async (cmdText: string, runKind: RunKind) => {
    if (!selectedProjectId) return;
    if (!cmdText.trim()) {
      toast.error("Command cannot be empty.");
      return;
    }
    setRunning(true);
    try {
      const res = await devAutomationApi.executeProjectCommand(
        selectedProjectId,
        {
          command: cmdText.trim(),
          kind: runKind,
          timeout_seconds: timeoutSec,
        },
      );
      setActiveExecution(res.execution);
      if (res.requires_approval) {
        toast.warning(
          "Command requires explicit approval. Review it in Execution History.",
        );
      } else if (res.execution.status === "succeeded") {
        toast.success(
          `Finished with exit code ${res.execution.exit_code ?? 0}`,
        );
      } else {
        toast.error(
          `Finished (${res.execution.status}, exit code ${res.execution.exit_code ?? "?"})`,
        );
      }
      await Promise.all([loadHistory(), refreshAll()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Command failed");
    } finally {
      setRunning(false);
    }
  };

  const handleCancel = async (executionId: string) => {
    try {
      const res = await devAutomationApi.cancelExecution(executionId);
      setActiveExecution(res.execution);
      toast.info("Execution cancelled.");
      await loadHistory();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Cancel failed");
    }
  };

  if (!selectedProject) {
    return (
      <AutomationShell
        title="Test & Build Runner"
        description="Execute detected project scripts and safe allowlisted commands on your Windows Local Agent."
        breadcrumb="Test & Build"
      >
        <EmptyStateCard
          title="No project selected"
          description="Select or register a local project to inspect its scripts and run tests or builds."
          action={
            <Button size="sm" asChild>
              <Link href="/workspace/automation/projects">Open Projects</Link>
            </Button>
          }
        />
      </AutomationShell>
    );
  }

  const detectedScripts = Object.entries(selectedProject.scripts_json ?? {});
  const streamedOutput =
    activeExecution && liveLogs[activeExecution.id]
      ? liveLogs[activeExecution.id]!
      : (activeExecution?.output ?? activeExecution?.error ?? "");

  return (
    <AutomationShell
      title={`Test & Build — ${selectedProject.display_name}`}
      description={selectedProject.local_path}
      breadcrumb="Test & Build"
    >
      {/* Detected Project Scripts */}
      <section className="border-border bg-card space-y-3 rounded-lg border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold tracking-wider uppercase">
              Detected Project Scripts ({detectedScripts.length})
            </h2>
            <p className="text-muted-foreground text-[11px]">
              Discovered directly from package.json / pyproject.toml during
              local agent inspection.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {selectedProject.package_managers_json.map((pm) => (
              <span
                key={pm}
                className="border-border bg-secondary rounded px-2 py-0.5 font-mono text-[10px]"
              >
                {pm}
              </span>
            ))}
          </div>
        </div>

        {detectedScripts.length === 0 ? (
          <p className="text-muted-foreground text-xs">
            No scripts automatically detected. Run a custom allowlisted command
            below (e.g. <code>pytest</code>, <code>pnpm run build</code>).
          </p>
        ) : (
          <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
            {detectedScripts.map(([scriptName, scriptBody]) => {
              const pm = selectedProject.package_managers_json[0] ?? "npm";
              const runCmd = `${pm} run ${scriptName}`;
              const inferredKind: RunKind = scriptName.includes("test")
                ? "test"
                : scriptName.includes("build")
                  ? "build"
                  : scriptName.includes("lint")
                    ? "lint"
                    : scriptName.includes("type")
                      ? "typecheck"
                      : "command";
              return (
                <div
                  key={scriptName}
                  className="border-border flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-semibold">{scriptName}</div>
                    <div className="text-muted-foreground truncate font-mono text-[10px]">
                      {scriptBody}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 shrink-0 gap-1 text-[11px]"
                    disabled={running}
                    onClick={() => void execute(runCmd, inferredKind)}
                  >
                    <Play className="size-3" />
                    Run
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Command Runner Form */}
      <section className="border-border bg-card space-y-3 rounded-lg border p-4">
        <h2 className="text-xs font-semibold tracking-wider uppercase">
          Execute Command
        </h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void execute(command, kind);
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <Select value={kind} onValueChange={(v) => setKind(v as RunKind)}>
            <SelectTrigger className="h-9 w-36 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="test">Test</SelectItem>
              <SelectItem value="build">Build</SelectItem>
              <SelectItem value="lint">Lint</SelectItem>
              <SelectItem value="typecheck">Typecheck</SelectItem>
              <SelectItem value="command">Command</SelectItem>
            </SelectContent>
          </Select>

          <Input
            placeholder="pytest -q  OR  pnpm run check"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            className="min-w-64 flex-1 font-mono text-xs"
          />

          <Input
            type="number"
            min={10}
            max={1800}
            value={timeoutSec}
            onChange={(e) => setTimeoutSec(Number(e.target.value) || 300)}
            className="h-9 w-24 font-mono text-xs"
            title="Timeout seconds"
          />

          <Button type="submit" size="sm" disabled={running || !command.trim()}>
            <Terminal className="mr-1.5 size-3.5" />
            {running ? "Running…" : "Execute"}
          </Button>
        </form>
      </section>

      {/* Live Output Panel */}
      {activeExecution && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold">
                Exit Code: {activeExecution.exit_code ?? "—"}
              </span>
              {activeExecution.duration_ms !== null && (
                <span className="text-muted-foreground font-mono">
                  Duration: {(activeExecution.duration_ms / 1000).toFixed(2)}s
                </span>
              )}
              {activeExecution.status === "awaiting_approval" && (
                <Link
                  href="/workspace/automation/history?status=awaiting_approval"
                  className="inline-flex items-center gap-1 text-amber-500 hover:underline"
                >
                  <ShieldAlert className="size-3.5" />
                  Approve command in Execution History
                </Link>
              )}
            </div>
            {activeExecution.status === "running" && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 text-xs text-red-500"
                onClick={() => void handleCancel(activeExecution.id)}
              >
                <Square className="size-3" />
                Cancel
              </Button>
            )}
          </div>
          <LiveTerminalPanel
            title={activeExecution.title}
            command={activeExecution.command}
            output={streamedOutput}
            status={activeExecution.status}
          />
        </section>
      )}

      {/* Recent Project Test & Build History */}
      <section className="border-border bg-card rounded-lg border p-4">
        <h3 className="mb-3 text-xs font-semibold tracking-wider uppercase">
          Recent Project Runs ({history.length})
        </h3>
        {history.length === 0 ? (
          <p className="text-muted-foreground text-xs">
            No runs recorded for this project yet.
          </p>
        ) : (
          <div className="divide-border divide-y">
            {history.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveExecution(item)}
                className="hover:bg-secondary/30 flex w-full flex-wrap items-center justify-between gap-2 py-2.5 text-left text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-medium">
                      {item.command}
                    </span>
                    <span className="text-muted-foreground text-[11px]">
                      ({item.kind})
                    </span>
                  </div>
                  <div className="text-muted-foreground text-[11px]">
                    {new Date(item.created_at).toLocaleString()} · Exit:{" "}
                    {item.exit_code ?? "—"} ·{" "}
                    {item.duration_ms !== null
                      ? `${(item.duration_ms / 1000).toFixed(2)}s`
                      : "—"}
                  </div>
                </div>
                <StatusBadge status={item.status} />
              </button>
            ))}
          </div>
        )}
      </section>
    </AutomationShell>
  );
}
