"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Code2,
  FolderGit2,
  GitBranch,
  Github,
  Laptop,
  PlaySquare,
  ShieldAlert,
  Terminal,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

import {
  AutomationShell,
  EmptyStateCard,
  StatusBadge,
} from "@/components/automation/automation-shell";
import { Button } from "@/components/ui/button";
import { devAutomationApi } from "@/core/dev-automation/api";
import { useDevAutomation } from "@/core/dev-automation/context";

export default function AutomationOverviewPage() {
  const queryClient = useQueryClient();
  const { setSelectedProjectId } = useDevAutomation();

  const { data, isLoading, error } = useQuery({
    queryKey: ["dev-automation", "overview"],
    queryFn: () => devAutomationApi.getOverview(),
    refetchInterval: 15_000,
  });

  const decideApproval = useMutation({
    mutationFn: ({
      id,
      decision,
    }: {
      id: string;
      decision: "approved" | "rejected";
    }) => devAutomationApi.decideApproval(id, decision),
    onSuccess: async (_, vars) => {
      toast.success(`Request ${vars.decision}`);
      await queryClient.invalidateQueries({ queryKey: ["dev-automation"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const openVSCode = useMutation({
    mutationFn: (projectId: string) =>
      devAutomationApi.openProjectTool(projectId, "vscode"),
    onSuccess: (res) => toast.success(`Launched VS Code at ${res.path}`),
    onError: (err: Error) => toast.error(err.message),
  });

  const counts = data?.counts;

  return (
    <AutomationShell
      title="Developer Automation Overview"
      description="Centralized control plane for local Windows projects, Git operations, schedules, workflows, and AI assistance."
      breadcrumb="Overview"
      actions={
        <Button size="sm" asChild className="h-8 text-xs">
          <Link href="/workspace/automation/projects">Manage Projects</Link>
        </Button>
      }
    >
      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-500">
          Failed to load overview: {error.message}
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Active Projects"
          value={isLoading ? "…" : String(counts?.projects_active ?? 0)}
          icon={<FolderGit2 className="size-4" />}
          href="/workspace/automation/projects"
        />
        <MetricCard
          label="Local Agents Online"
          value={
            isLoading
              ? "…"
              : `${counts?.devices_online ?? 0} / ${counts?.devices_total ?? 0}`
          }
          icon={<Laptop className="size-4" />}
          href="/workspace/automation/agent"
        />
        <MetricCard
          label="Active Schedules"
          value={isLoading ? "…" : String(counts?.automations_enabled ?? 0)}
          icon={<Activity className="size-4" />}
          href="/workspace/automation/automations"
        />
        <MetricCard
          label="GitHub Link"
          value={
            data?.github.connected
              ? `@${data.github.username}`
              : "Not Connected"
          }
          icon={<Github className="size-4" />}
          href="/workspace/automation/github"
        />
      </div>

      {/* Onboarding Banner when no agent or no project */}
      {!isLoading &&
        ((counts?.devices_total ?? 0) === 0 ||
          (counts?.projects_active ?? 0) === 0) && (
          <div className="border-border bg-card rounded-lg border p-5">
            <h2 className="text-sm font-semibold">
              Guided Setup: Connect Your Windows Laptop
            </h2>
            <p className="text-muted-foreground mt-1 text-xs">
              LuminaAI runs alongside VS Code through a lightweight, paired
              Windows Local Agent.
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <div className="border-border bg-background rounded-md border p-3.5">
                <div className="font-mono text-[11px] font-semibold uppercase">
                  1. Pair Local Agent
                </div>
                <p className="text-muted-foreground mt-1 text-xs">
                  Generate a pairing code and run the Local Agent daemon on your
                  Windows machine.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  asChild
                  className="mt-3 h-7 text-xs"
                >
                  <Link href="/workspace/automation/agent">
                    Open Local Agent <ArrowRight className="ml-1 size-3" />
                  </Link>
                </Button>
              </div>
              <div className="border-border bg-background rounded-md border p-3.5">
                <div className="font-mono text-[11px] font-semibold uppercase">
                  2. Register VS Code Projects
                </div>
                <p className="text-muted-foreground mt-1 text-xs">
                  Browse local folders to auto-detect Git remotes, branches,
                  languages, and scripts.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  asChild
                  className="mt-3 h-7 text-xs"
                >
                  <Link href="/workspace/automation/projects">
                    Add Project <ArrowRight className="ml-1 size-3" />
                  </Link>
                </Button>
              </div>
              <div className="border-border bg-background rounded-md border p-3.5">
                <div className="font-mono text-[11px] font-semibold uppercase">
                  3. Automate & Monitor
                </div>
                <p className="text-muted-foreground mt-1 text-xs">
                  Schedule safe daily Git syncs, run test/build matrices, or
                  build visual DAG workflows.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  asChild
                  className="mt-3 h-7 text-xs"
                >
                  <Link href="/workspace/automation/automations">
                    Configure Schedules <ArrowRight className="ml-1 size-3" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        )}

      {/* Pending Approvals */}
      {(data?.pending_approvals?.length ?? 0) > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-4 text-amber-500" />
            <h2 className="text-sm font-semibold">Pending Approvals</h2>
          </div>
          <div className="divide-border border-border bg-card divide-y rounded-lg border">
            {data!.pending_approvals.map((appr) => (
              <div
                key={appr.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium">{appr.summary}</div>
                  {appr.command_preview && (
                    <code className="text-muted-foreground mt-1 block font-mono text-xs">
                      {appr.command_preview}
                    </code>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={decideApproval.isPending}
                    onClick={() =>
                      decideApproval.mutate({
                        id: appr.id,
                        decision: "rejected",
                      })
                    }
                    className="h-8 gap-1 text-xs text-red-500"
                  >
                    <XCircle className="size-3.5" />
                    Reject
                  </Button>
                  <Button
                    size="sm"
                    disabled={decideApproval.isPending}
                    onClick={() =>
                      decideApproval.mutate({
                        id: appr.id,
                        decision: "approved",
                      })
                    }
                    className="h-8 gap-1 text-xs"
                  >
                    <CheckCircle2 className="size-3.5" />
                    Approve & Run
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Two-Column Projects + Recent Executions */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Registered Projects</h2>
            <Link
              href="/workspace/automation/projects"
              className="text-muted-foreground hover:text-foreground text-xs"
            >
              View all
            </Link>
          </div>
          {data?.projects.length ? (
            <div className="divide-border border-border bg-card divide-y rounded-lg border">
              {data.projects.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 p-3.5"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/workspace/automation/projects/${p.id}`}
                      onClick={() => setSelectedProjectId(p.id)}
                      className="text-sm font-medium hover:underline"
                    >
                      {p.display_name}
                    </Link>
                    <div className="text-muted-foreground truncate font-mono text-[11px]">
                      {p.local_path}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      {p.current_branch && (
                        <span className="border-border bg-secondary inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px]">
                          <GitBranch className="size-3" />
                          {p.current_branch}
                        </span>
                      )}
                      {p.languages_json.slice(0, 3).map((lang) => (
                        <span
                          key={lang}
                          className="text-muted-foreground font-mono text-[10px]"
                        >
                          {lang}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      onClick={() => openVSCode.mutate(p.id)}
                      title="Open in VS Code"
                    >
                      <Code2 className="size-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      asChild
                      className="h-7 px-2 text-xs"
                      onClick={() => setSelectedProjectId(p.id)}
                    >
                      <Link href="/workspace/automation/git">Git</Link>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      asChild
                      className="h-7 px-2 text-xs"
                      onClick={() => setSelectedProjectId(p.id)}
                    >
                      <Link href="/workspace/automation/test-build">
                        <PlaySquare className="size-3.5" />
                      </Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyStateCard
              title="No projects registered"
              description="Pair your Windows Local Agent and add a local repository directory."
              action={
                <Button size="sm" asChild className="text-xs">
                  <Link href="/workspace/automation/projects">Add Project</Link>
                </Button>
              }
            />
          )}
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent Executions</h2>
            <Link
              href="/workspace/automation/history"
              className="text-muted-foreground hover:text-foreground text-xs"
            >
              Full history
            </Link>
          </div>
          {data?.recent_executions.length ? (
            <div className="divide-border border-border bg-card divide-y rounded-lg border">
              {data.recent_executions.slice(0, 7).map((ex) => (
                <div
                  key={ex.id}
                  className="flex items-center justify-between gap-3 p-3.5"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/workspace/automation/history?executionId=${ex.id}`}
                      className="block truncate text-sm font-medium hover:underline"
                    >
                      {ex.title}
                    </Link>
                    <div className="text-muted-foreground mt-0.5 flex items-center gap-2 font-mono text-[11px]">
                      <span>{ex.kind}</span>
                      <span>·</span>
                      <span>{ex.trigger}</span>
                      {ex.duration_ms !== null && (
                        <>
                          <span>·</span>
                          <span>{ex.duration_ms}ms</span>
                        </>
                      )}
                    </div>
                  </div>
                  <StatusBadge status={ex.status} />
                </div>
              ))}
            </div>
          ) : (
            <EmptyStateCard
              title="No executions yet"
              description="Run a Git command, test suite, build, or workflow to see real execution telemetry here."
              action={
                <Button size="sm" variant="outline" asChild className="text-xs">
                  <Link href="/workspace/automation/command-center">
                    <Terminal className="mr-1.5 size-3.5" />
                    Command Center
                  </Link>
                </Button>
              }
            />
          )}
        </section>
      </div>
    </AutomationShell>
  );
}

function MetricCard({
  label,
  value,
  icon,
  href,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="border-border bg-card hover:bg-accent/50 flex flex-col justify-between rounded-lg border p-4 transition-colors"
    >
      <div className="text-muted-foreground flex items-center justify-between text-xs">
        <span>{label}</span>
        {icon}
      </div>
      <div className="mt-2 truncate font-mono text-xl font-semibold tracking-tight">
        {value}
      </div>
    </Link>
  );
}
