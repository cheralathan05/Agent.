"use client";

import {
  CheckCircle2,
  Search,
  ShieldAlert,
  Square,
  XCircle,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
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
import type {
  DevApprovalRequest,
  DevExecution,
  DevWorkflowStep,
} from "@/core/dev-automation/types";

function ExecutionHistoryContent() {
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get("status") ?? "all";
  const { projects, liveLogs, refreshAll } = useDevAutomation();

  const [executions, setExecutions] = useState<DevExecution[]>([]);
  const [total, setTotal] = useState(0);
  const [approvals, setApprovals] = useState<DevApprovalRequest[]>([]);
  const [projectFilter, setProjectFilter] = useState("all");
  const [kindFilter, setKindFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [searchText, setSearchText] = useState("");
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);

  const [selectedDetail, setSelectedDetail] = useState<{
    execution: DevExecution;
    steps: DevWorkflowStep[];
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [execRes, appRes] = await Promise.all([
        devAutomationApi.listExecutions({
          project_id: projectFilter === "all" ? undefined : projectFilter,
          kind: kindFilter === "all" ? undefined : kindFilter,
          status: statusFilter === "all" ? undefined : statusFilter,
          search: searchText.trim() || undefined,
          limit: 30,
          offset,
        }),
        devAutomationApi.listApprovals("pending"),
      ]);
      setExecutions(execRes.executions);
      setTotal(execRes.total);
      setApprovals(appRes.approvals);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load execution logs",
      );
    } finally {
      setLoading(false);
    }
  }, [projectFilter, kindFilter, statusFilter, searchText, offset]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openDetail = async (executionId: string) => {
    try {
      const detail = await devAutomationApi.getExecutionDetail(executionId);
      setSelectedDetail(detail);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load execution detail",
      );
    }
  };

  const handleApproval = async (
    approvalId: string,
    decision: "approved" | "rejected",
  ) => {
    try {
      const res = await devAutomationApi.decideApproval(approvalId, decision);
      toast.success(
        decision === "approved"
          ? "Action approved and executed."
          : "Action rejected.",
      );
      if (res.execution) {
        setSelectedDetail({ execution: res.execution, steps: [] });
      }
      await Promise.all([loadData(), refreshAll()]);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Approval action failed",
      );
    }
  };

  const handleCancel = async (executionId: string) => {
    try {
      const res = await devAutomationApi.cancelExecution(executionId);
      setSelectedDetail({ execution: res.execution, steps: [] });
      toast.info("Execution cancelled.");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Cancel failed");
    }
  };

  const projectMap = new Map(projects.map((p) => [p.id, p.display_name]));

  return (
    <AutomationShell
      title="Execution History & Approvals"
      description="Inspect every command, test, build, Git operation, automation job, and pending approval gate."
      breadcrumb="Execution History"
      showProjectSelector={false}
    >
      {/* Pending Approvals Panel */}
      {approvals.length > 0 && (
        <section className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-500">
            <ShieldAlert className="size-4" />
            Pending Approval Requests ({approvals.length})
          </div>
          <div className="space-y-2">
            {approvals.map((req) => (
              <div
                key={req.id}
                className="border-border bg-card flex flex-wrap items-center justify-between gap-3 rounded-md border px-3.5 py-2.5 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-semibold">{req.summary}</div>
                  <code className="text-muted-foreground font-mono text-[11px]">
                    {req.command_preview}
                  </code>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10"
                    onClick={() => void handleApproval(req.id, "approved")}
                  >
                    <CheckCircle2 className="size-3.5" />
                    Approve & Run
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 border-red-500/40 text-red-500 hover:bg-red-500/10"
                    onClick={() => void handleApproval(req.id, "rejected")}
                  >
                    <XCircle className="size-3.5" />
                    Reject
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filters */}
      <div className="border-border bg-card flex flex-wrap items-center gap-2.5 rounded-lg border p-3">
        <div className="relative min-w-52 flex-1">
          <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-3.5" />
          <Input
            placeholder="Search command, title, or output…"
            value={searchText}
            onChange={(e) => {
              setOffset(0);
              setSearchText(e.target.value);
            }}
            className="h-8 pl-8 text-xs"
          />
        </div>

        <Select
          value={projectFilter}
          onValueChange={(v) => {
            setOffset(0);
            setProjectFilter(v);
          }}
        >
          <SelectTrigger className="h-8 w-44 text-xs">
            <SelectValue placeholder="All Projects" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Projects</SelectItem>
            {projects.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.display_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={kindFilter}
          onValueChange={(v) => {
            setOffset(0);
            setKindFilter(v);
          }}
        >
          <SelectTrigger className="h-8 w-36 text-xs">
            <SelectValue placeholder="All Kinds" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Kinds</SelectItem>
            <SelectItem value="git">Git</SelectItem>
            <SelectItem value="test">Test</SelectItem>
            <SelectItem value="build">Build</SelectItem>
            <SelectItem value="command">Command</SelectItem>
            <SelectItem value="automation">Automation</SelectItem>
            <SelectItem value="workflow">Workflow</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={statusFilter}
          onValueChange={(v) => {
            setOffset(0);
            setStatusFilter(v);
          }}
        >
          <SelectTrigger className="h-8 w-40 text-xs">
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="succeeded">Succeeded</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
            <SelectItem value="running">Running</SelectItem>
            <SelectItem value="awaiting_approval">Awaiting Approval</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Executions List + Detail Split */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-6">
          {loading ? (
            <div className="border-border bg-card rounded-lg border p-6 text-center text-xs">
              Loading execution records…
            </div>
          ) : executions.length === 0 ? (
            <EmptyStateCard
              title="No matching executions"
              description="Run a Git operation, test, workflow, or batch command to inspect execution records."
            />
          ) : (
            <div className="border-border bg-card divide-border divide-y rounded-lg border">
              {executions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void openDetail(item.id)}
                  className={`hover:bg-secondary/30 flex w-full items-start justify-between gap-3 px-4 py-3 text-left text-xs ${
                    selectedDetail?.execution.id === item.id
                      ? "bg-secondary/40"
                      : ""
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold">
                        {item.title}
                      </span>
                      <Badge
                        variant="outline"
                        className="font-mono text-[10px]"
                      >
                        {item.kind}
                      </Badge>
                    </div>
                    {item.command && (
                      <code className="text-muted-foreground block truncate font-mono text-[11px]">
                        $ {item.command}
                      </code>
                    )}
                    <div className="text-muted-foreground flex flex-wrap gap-2 text-[10px]">
                      {item.project_id && (
                        <span>
                          {projectMap.get(item.project_id) ?? item.project_id}
                        </span>
                      )}
                      <span>{new Date(item.created_at).toLocaleString()}</span>
                      {item.duration_ms !== null && (
                        <span>{(item.duration_ms / 1000).toFixed(2)}s</span>
                      )}
                    </div>
                  </div>
                  <StatusBadge status={item.status} />
                </button>
              ))}
            </div>
          )}

          {total > 30 && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                Showing {offset + 1}–{Math.min(offset + 30, total)} of {total}
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={offset === 0}
                  onClick={() => setOffset((o) => Math.max(0, o - 30))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={offset + 30 >= total}
                  onClick={() => setOffset((o) => o + 30)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Right Detail Panel */}
        <div className="space-y-3 lg:col-span-6">
          {!selectedDetail ? (
            <EmptyStateCard
              title="Select an execution"
              description="Choose an execution record on the left to inspect logs, exit codes, commit hashes, and workflow step traces."
            />
          ) : (
            <div className="space-y-3">
              <div className="border-border bg-card space-y-2 rounded-lg border p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">
                    {selectedDetail.execution.title}
                  </h3>
                  <div className="flex items-center gap-2">
                    {selectedDetail.execution.status === "running" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 text-red-500"
                        onClick={() =>
                          void handleCancel(selectedDetail.execution.id)
                        }
                      >
                        <Square className="size-3" />
                        Cancel
                      </Button>
                    )}
                    <StatusBadge status={selectedDetail.execution.status} />
                  </div>
                </div>
                <div className="text-muted-foreground grid grid-cols-2 gap-2 font-mono text-[11px]">
                  <div>Trigger: {selectedDetail.execution.trigger}</div>
                  <div>
                    Exit Code: {selectedDetail.execution.exit_code ?? "—"}
                  </div>
                  {selectedDetail.execution.commit_hash && (
                    <div className="col-span-2">
                      Commit Hash: {selectedDetail.execution.commit_hash}
                    </div>
                  )}
                </div>
              </div>

              {selectedDetail.steps.length > 0 && (
                <div className="border-border bg-card space-y-2 rounded-lg border p-4">
                  <h4 className="text-xs font-semibold tracking-wider uppercase">
                    Workflow Steps ({selectedDetail.steps.length})
                  </h4>
                  {selectedDetail.steps.map((step) => (
                    <div
                      key={step.id}
                      className="border-border flex items-center justify-between rounded border px-3 py-2 text-xs"
                    >
                      <span className="font-medium">
                        {step.label}{" "}
                        <span className="text-muted-foreground font-mono text-[11px]">
                          ({step.node_type})
                        </span>
                      </span>
                      <StatusBadge status={step.status} />
                    </div>
                  ))}
                </div>
              )}

              <LiveTerminalPanel
                title="Execution Output"
                command={selectedDetail.execution.command}
                output={
                  liveLogs[selectedDetail.execution.id] ??
                  selectedDetail.execution.output ??
                  selectedDetail.execution.error ??
                  ""
                }
                status={selectedDetail.execution.status}
              />
            </div>
          )}
        </div>
      </div>
    </AutomationShell>
  );
}

export default function ExecutionHistoryPage() {
  return (
    <Suspense
      fallback={
        <div className="text-muted-foreground p-6 text-xs">
          Loading execution history…
        </div>
      }
    >
      <ExecutionHistoryContent />
    </Suspense>
  );
}
